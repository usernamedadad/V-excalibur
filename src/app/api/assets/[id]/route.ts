const retired = () => Response.json({ success: false, message: "This endpoint is retired. Projects and settings are stored in your browser." }, { status: 410, headers: { "Cache-Control": "no-store" } });
export { retired as GET, retired as POST, retired as PUT, retired as PATCH, retired as DELETE };
