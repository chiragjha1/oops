import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isR2Configured } from "@/lib/env";
import { signR2PutUrl } from "@/lib/storage/r2";
import {
  ALLOWED_CAPTION_MIME_TYPES,
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_VIDEO_MIME_TYPES,
} from "@/lib/videos/validation";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isR2Configured()) {
    return NextResponse.json(
      { error: "Cloudflare R2 storage is not configured on the server." },
      { status: 503 }
    );
  }

  let body: {
    kind?: "videos" | "thumbnails" | "captions";
    key?: string;
    contentType?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const kind = body.kind;
  const key = body.key?.trim();
  const contentType = body.contentType?.trim();

  if (
    !kind ||
    !key ||
    !contentType ||
    !["videos", "thumbnails", "captions"].includes(kind)
  ) {
    return NextResponse.json({ error: "Invalid upload parameters" }, { status: 400 });
  }

  // Enforce strict ownership prefix: {kind}/{user.id}/...
  if (!key.startsWith(`${kind}/${user.id}/`) || key.includes("..")) {
    return NextResponse.json({ error: "Forbidden object key" }, { status: 403 });
  }

  if (
    (kind === "videos" && !ALLOWED_VIDEO_MIME_TYPES.has(contentType)) ||
    (kind === "thumbnails" && !ALLOWED_IMAGE_MIME_TYPES.has(contentType)) ||
    (kind === "captions" && !ALLOWED_CAPTION_MIME_TYPES.has(contentType))
  ) {
    return NextResponse.json({ error: "Unsupported MIME type" }, { status: 400 });
  }

  const url = await signR2PutUrl(key, contentType, 900);
  return NextResponse.json({ url, key });
}
