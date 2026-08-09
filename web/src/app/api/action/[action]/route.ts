import { NextRequest, NextResponse } from 'next/server';

const FUNCTIONS_URL =
  process.env.FUNCTIONS_URL ||
  process.env.NEXT_PUBLIC_FUNCTIONS_URL ||
  'http://localhost:3001';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ action: string }> }
) {
  try {
    const { action } = await params;
    const body = await req.json();

    const res = await fetch(`${FUNCTIONS_URL}/${action}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (error: any) {
    return NextResponse.json(
      { message: error.message || 'Action proxy error' },
      { status: 500 }
    );
  }
}
