import { renderReportImage } from "./og";

export const alt = "Estimated annual LLM API savings for this workload";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return renderReportImage(slug);
}
