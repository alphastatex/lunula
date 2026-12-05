export function registerLeadRoutes(app, { repository }) {
  app.get("/api/leads", async () => {
    return { ok: true, leads: await repository.listLeads() };
  });

  app.post("/api/leads", async (request, reply) => {
    const body = request.body || {};
    const name = String(body.name || "").trim();
    const contact = String(body.contact || "").trim();
    const text = String(body.text || "").trim();

    if (!name || !contact) {
      return reply.code(400).send({ ok: false, error: "name and contact are required" });
    }

    const lead = await repository.createLead({
      source: body.source === "mini-app" ? "mini-app" : "admin",
      name,
      contact,
      text,
    });

    return reply.code(201).send({ ok: true, lead });
  });

  app.delete("/api/leads/:id", async (request, reply) => {
    const deleted = await repository.deleteLead(request.params.id);
    if (!deleted) {
      return reply.code(404).send({ ok: false, error: "lead not found" });
    }
    return { ok: true };
  });

  app.patch("/api/leads/:id", async (request, reply) => {
    const status = String((request.body && request.body.status) || "");
    if (!["new", "in_progress", "done"].includes(status)) {
      return reply.code(400).send({ ok: false, error: "invalid status" });
    }
    const lead = await repository.updateLeadStatus(request.params.id, status);
    if (!lead) {
      return reply.code(404).send({ ok: false, error: "lead not found" });
    }
    return { ok: true, lead };
  });
}
