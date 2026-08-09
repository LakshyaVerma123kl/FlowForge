import { NextRequest, NextResponse } from 'next/server';

const HASURA_ENDPOINT =
  process.env.HASURA_GRAPHQL_ENDPOINT ||
  process.env.NEXT_PUBLIC_GRAPHQL_ENDPOINT ||
  'http://localhost:8080/v1/graphql';

const HASURA_ADMIN_SECRET =
  process.env.HASURA_GRAPHQL_ADMIN_SECRET ||
  process.env.HASURA_ADMIN_SECRET ||
  'nhost-admin-secret';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { query, variables, userId, role } = body;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-hasura-admin-secret': HASURA_ADMIN_SECRET,
    };

    if (userId) {
      headers['x-hasura-role'] = role || 'user';
      headers['x-hasura-user-id'] = userId;
    }

    const res = await fetch(HASURA_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify({ query, variables }),
    });

    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (error: any) {
    return NextResponse.json(
      { errors: [{ message: error.message || 'Internal GraphQL error' }] },
      { status: 500 }
    );
  }
}
