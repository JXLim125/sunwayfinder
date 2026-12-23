import type { MetadataRoute } from "next";

/** A student project with sample data: no search engine should list it. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
