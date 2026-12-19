// Keep the original viewer hostname read-only. Only the manager receives ADMIN_KEY.
import service from "./worker.mjs";
export default {
  fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (["/admin", "/admin/", "/admin.html"].includes(path))
      return Response.redirect("https://bakbo-manager.hajjanggun.workers.dev/admin", 302);
    if (request.method === "GET" && path.startsWith("/api/position/"))
      return service.fetch(request, { DB: env.DB });
    return new Response("Not found", {status:404});
  }
};
