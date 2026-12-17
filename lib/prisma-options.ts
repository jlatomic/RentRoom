export function prismaPgOptions(connectionString: string): { schema?: string } {
  try {
    const schema = new URL(connectionString).searchParams.get("schema");
    return schema ? { schema } : {};
  } catch {
    return {};
  }
}
