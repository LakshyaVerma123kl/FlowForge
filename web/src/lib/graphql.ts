const HASURA_ENDPOINT = process.env.NEXT_PUBLIC_GRAPHQL_ENDPOINT || 'http://localhost:8080/v1/graphql';
const HASURA_WS_ENDPOINT = process.env.NEXT_PUBLIC_GRAPHQL_WS_ENDPOINT || 'ws://localhost:8080/v1/graphql';
const HASURA_ADMIN_SECRET = 'nhost-admin-secret';
const FUNCTIONS_URL = process.env.NEXT_PUBLIC_FUNCTIONS_URL || 'http://localhost:3001';

// ============================================================
// GraphQL HTTP Client
// ============================================================

export async function graphqlQuery<T = any>(
  query: string,
  variables?: Record<string, any>,
  userId?: string
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-hasura-admin-secret': HASURA_ADMIN_SECRET,
  };

  if (userId) {
    headers['x-hasura-role'] = 'user';
    headers['x-hasura-user-id'] = userId;
  }

  const res = await fetch(HASURA_ENDPOINT, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables }),
  });

  const json = await res.json();

  if (json.errors) {
    console.error('GraphQL errors:', json.errors);
    throw new Error(json.errors[0]?.message || 'GraphQL error');
  }

  return json.data as T;
}

// ============================================================
// GraphQL Subscription via WebSocket
// ============================================================

export function createSubscription(
  query: string,
  variables: Record<string, any>,
  onData: (data: any) => void,
  onError?: (error: any) => void,
  userId?: string
): () => void {
  const wsUrl = new URL(HASURA_WS_ENDPOINT);
  const ws = new WebSocket(wsUrl.toString(), 'graphql-ws');
  let closed = false;

  ws.onopen = () => {
    // Init connection with auth
    const payload: any = {
      headers: {
        'x-hasura-admin-secret': HASURA_ADMIN_SECRET,
      },
    };

    if (userId) {
      payload.headers['x-hasura-role'] = 'user';
      payload.headers['x-hasura-user-id'] = userId;
    }

    ws.send(JSON.stringify({ type: 'connection_init', payload }));
  };

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);

    switch (msg.type) {
      case 'connection_ack':
        // Start subscription
        ws.send(JSON.stringify({
          id: '1',
          type: 'start',
          payload: { query, variables },
        }));
        break;

      case 'data':
        if (msg.payload?.data) {
          onData(msg.payload.data);
        }
        break;

      case 'error':
        console.error('Subscription error:', msg.payload);
        onError?.(msg.payload);
        break;

      case 'complete':
        break;
    }
  };

  ws.onerror = (err) => {
    console.error('WebSocket error:', err);
    onError?.(err);
  };

  ws.onclose = () => {
    if (!closed) {
      // Auto-reconnect after 3 seconds
      setTimeout(() => {
        if (!closed) {
          console.log('Reconnecting subscription...');
          const unsub = createSubscription(query, variables, onData, onError, userId);
          // Replace the cleanup function
          cleanup = unsub;
        }
      }, 3000);
    }
  };

  let cleanup = () => {
    closed = true;
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ id: '1', type: 'stop' }));
      ws.close();
    }
  };

  return () => cleanup();
}

// ============================================================
// Action Calls (via Functions Server)
// ============================================================

export async function callAction(
  actionName: string,
  input: Record<string, any>,
  userId?: string
): Promise<any> {
  // Call via Hasura Actions (GraphQL mutation)
  const sessionVars: Record<string, string> = {};
  if (userId) {
    sessionVars['x-hasura-user-id'] = userId;
    sessionVars['x-hasura-role'] = 'user';
  }

  // Direct call to functions server for simpler auth handling
  const res = await fetch(`${FUNCTIONS_URL}/${actionName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      input,
      session_variables: sessionVars,
    }),
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.message || `Action ${actionName} failed`);
  }

  return data;
}
