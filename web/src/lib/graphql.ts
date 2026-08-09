export async function graphqlQuery<T = any>(
  query: string,
  variables?: Record<string, any>,
  userId?: string,
  role?: string
): Promise<T> {
  const isBrowser = typeof window !== 'undefined';
  const endpoint = isBrowser
    ? '/api/graphql'
    : (process.env.HASURA_GRAPHQL_ENDPOINT ||
       process.env.NEXT_PUBLIC_GRAPHQL_ENDPOINT ||
       'http://localhost:8080/v1/graphql');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (!isBrowser) {
    headers['x-hasura-admin-secret'] =
      process.env.HASURA_GRAPHQL_ADMIN_SECRET ||
      process.env.HASURA_ADMIN_SECRET ||
      'nhost-admin-secret';
    if (userId) {
      headers['x-hasura-role'] = role || 'user';
      headers['x-hasura-user-id'] = userId;
    }
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables, userId, role }),
  });

  const json = await res.json();

  if (json.errors) {
    console.error('GraphQL errors:', json.errors);
    throw new Error(json.errors[0]?.message || 'GraphQL error');
  }

  return json.data as T;
}

export function createSubscription(
  query: string,
  variables: Record<string, any>,
  onData: (data: any) => void,
  onError?: (error: any) => void,
  userId?: string
): () => void {
  const wsEndpoint =
    process.env.NEXT_PUBLIC_GRAPHQL_WS_ENDPOINT || 'ws://localhost:8080/v1/graphql';

  let closed = false;
  let ws: WebSocket | null = null;
  let intervalId: any = null;

  try {
    const wsUrl = new URL(wsEndpoint);
    ws = new WebSocket(wsUrl.toString(), 'graphql-ws');

    ws.onopen = () => {
      const payload: any = {
        headers: {
          'x-hasura-admin-secret': 'nhost-admin-secret',
        },
      };

      if (userId) {
        payload.headers['x-hasura-role'] = 'user';
        payload.headers['x-hasura-user-id'] = userId;
      }

      ws?.send(JSON.stringify({ type: 'connection_init', payload }));
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        switch (msg.type) {
          case 'connection_ack':
            ws?.send(
              JSON.stringify({
                id: '1',
                type: 'start',
                payload: { query, variables },
              })
            );
            break;
          case 'data':
            if (msg.payload?.data) {
              onData(msg.payload.data);
            }
            break;
          case 'error':
            console.warn('Subscription message error:', msg.payload);
            onError?.(msg.payload);
            break;
          case 'complete':
            break;
        }
      } catch (e) {
        console.error('Failed to parse WS message', e);
      }
    };

    ws.onerror = (err) => {
      console.warn('WebSocket error, falling back to polling:', err);
      onError?.(err);
    };

    ws.onclose = () => {
      if (!closed) {
        // Fallback polling every 2 seconds if WS closes
        intervalId = setInterval(async () => {
          if (closed) return;
          try {
            const data = await graphqlQuery(query, variables, userId);
            onData(data);
          } catch (err) {
            // ignore polling errors
          }
        }, 2000);
      }
    };
  } catch (e) {
    // If WS creation fails, fallback to polling
    intervalId = setInterval(async () => {
      if (closed) return;
      try {
        const data = await graphqlQuery(query, variables, userId);
        onData(data);
      } catch (err) {
        // ignore polling errors
      }
    }, 2000);
  }

  return () => {
    closed = true;
    if (intervalId) clearInterval(intervalId);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ id: '1', type: 'stop' }));
      ws.close();
    }
  };
}

export async function callAction(
  actionName: string,
  input: Record<string, any>,
  userId?: string
): Promise<any> {
  const isBrowser = typeof window !== 'undefined';
  const endpoint = isBrowser
    ? `/api/action/${actionName}`
    : `${
        process.env.FUNCTIONS_URL ||
        process.env.NEXT_PUBLIC_FUNCTIONS_URL ||
        'http://localhost:3001'
      }/${actionName}`;

  const sessionVars: Record<string, string> = {};
  if (userId) {
    sessionVars['x-hasura-user-id'] = userId;
    sessionVars['x-hasura-role'] = 'user';
  }

  const res = await fetch(endpoint, {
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
