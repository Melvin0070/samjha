import { demoCall } from "@/telephony/demo";

export const dynamic = "force-static";

export async function GET() {
  return Response.json(await demoCall());
}
