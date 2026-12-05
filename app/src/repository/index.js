// Интерфейс хранилища. Реализации: memory.js (спайк), позже YDB/Postgres.
//
// createLead(input) -> Lead
// listLeads() -> Lead[]
// getLead(id) -> Lead | null
// updateLeadStatus(id, status) -> Lead | null
// deleteLead(id) -> boolean (true — удалена)

export const LEAD_STATUSES = ["new", "in_progress", "done"];
