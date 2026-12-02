import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isR2Configured } from "@/lib/env";
import {
  abortR2MultipartUpload,
  completeR2MultipartUpload,
  createR2MultipartUpload,
  signR2UploadPartUrl,
} from "@/lib/storage/r2";
import { ALLOWED_VIDEO_MIME_TYPES } from "@/lib/videos/validation";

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
    action?: "create" | "sign-part" | "complete" | "abort";
    key?: string;
    contentType?: string;
    uploadId?: string;
    partNumber?: number;
    parts?: Array<{ PartNumber: number; ETag: string }>;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const key = body.key?.trim();
  if (!key || !key.startsWith(`videos/${user.id}/`) || key.includes("..")) {
    return NextResponse.json({ error: "Forbidden object key" }, { status: 403 });
  }

  if (body.action === "create") {
    const contentType = body.contentType?.trim() || "";
    if (!ALLOWED_VIDEO_MIME_TYPES.has(contentType)) {
      return NextResponse.json({ error: "Unsupported video MIME type" }, { status: 400 });
    }
    const uploadId = await createR2MultipartUpload(key, contentType);
    return NextResponse.json({ uploadId, key });
  }

  if (body.action === "sign-part") {
    const uploadId = body.uploadId?.trim();
    const partNumber = Number(body.partNumber);
    if (!uploadId || !Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10000) {
      return NextResponse.json({ error: "Invalid part parameters" }, { status: 400 });
    }
    const url = await signR2UploadPartUrl(key, uploadId, partNumber, 900);
    return NextResponse.json({ url });
  }

  if (body.action === "complete") {
    const uploadId = body.uploadId?.trim();
    const parts = body.parts;
    if (!uploadId || !Array.isArray(parts) || parts.length === 0) {
      return NextResponse.json({ error: "Missing multipart completion parts" }, { status: 400 });
    }
    await completeR2MultipartUpload(key, uploadId, parts);
    return NextResponse.json({ ok: true });
  }

  if (body.action === "abort") {
    const uploadId = body.uploadId?.trim();
    if (!uploadId) {
      return NextResponse.json({ error: "Missing uploadId" }, { status: 400 });
    }
    await abortR2MultipartUpload(key, uploadId);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
