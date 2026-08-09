import { NextRequest, NextResponse } from 'next/server';

const GRAPHQL_ENDPOINT =
  process.env.NHOST_GRAPHQL_URL ||
  process.env.NEXT_PUBLIC_GRAPHQL_ENDPOINT ||
  process.env.HASURA_GRAPHQL_ENDPOINT ||
  'https://vlvjmpkxcpcgglnfwyed.graphql.ap-south-1.nhost.run/v1';

const ADMIN_SECRET =
  process.env.HASURA_GRAPHQL_ADMIN_SECRET ||
  process.env.HASURA_ADMIN_SECRET;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { query, variables, userId, role } = body;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (ADMIN_SECRET && ADMIN_SECRET !== 'nhost-admin-secret') {
      headers['x-hasura-admin-secret'] = ADMIN_SECRET;
      if (userId) {
        headers['x-hasura-role'] = role || 'user';
        headers['x-hasura-user-id'] = userId;
      }
    } else {
      headers['x-hasura-role'] = 'public';
    }

    const res = await fetch(GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify({ query, variables }),
    });

    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (error: any) {
    return NextResponse.json(
      { errors: [{ message: error.message || 'Internal GraphQL proxy error' }] },
      { status: 500 }
    );
  }
}
