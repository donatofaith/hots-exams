export type School = "certificate" | "diploma" | "bachelor";
export const schools: { id: School; name: string }[] = [{ id: "certificate", name: "Certificate" }, { id: "diploma", name: "Diploma" }, { id: "bachelor", name: "Bachelor" }];
export const schoolName = (id: School | null | undefined) => schools.find((s) => s.id === id)?.name ?? "All schools";
