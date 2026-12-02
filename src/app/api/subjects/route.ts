import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { slugify } from "@/lib/videos/validation";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { name?: string; semester?: number | null };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const name = body.name?.trim();
  const slug = name ? slugify(name) : "";
  if (!name || !slug) {
    return NextResponse.json({ error: "Subject name is required" }, { status: 400 });
  }

  // Return existing subject if it already exists by slug
  const { data: existing } = await supabase
    .from("subjects")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({ subject: existing });
  }

  const writer = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase;
  const { data: created, error } = await writer
    .from("subjects")
    .insert({
      name,
      slug,
      semester: body.semester ?? null,
      created_by: user.id,
    })
    .select("*")
    .single();

  if (error) {
    // Handle race condition on concurrent creation of the same slug
    const { data: fallback } = await supabase
      .from("subjects")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();
    if (fallback) {
      return NextResponse.json({ subject: fallback });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ subject: created });
}
