export type User = {
  id: string;
  name: string;
  email: string;
  userType: "JetOrganizer" | "Account" | "Aircraft Owner";
  roles: string;
  createdAt: string;
  status: "Active" | "Inactive";
};

export const sampleUsers: readonly User[] = [
  { id: "1", name: "Alex Morgan", email: "alex.morgan@example.com", userType: "JetOrganizer", roles: "Superadmin", createdAt: "2025-08-25", status: "Active" },
  { id: "2", name: "Jordan Lee", email: "jordan.lee@example.com", userType: "Account", roles: "Admin", createdAt: "2025-08-26", status: "Active" },
  { id: "3", name: "Casey Brooks", email: "casey.brooks@example.com", userType: "Account", roles: "Pilot, Director of Operations", createdAt: "2025-08-28", status: "Active" },
  { id: "4", name: "Morgan Taylor", email: "morgan.taylor@example.com", userType: "Aircraft Owner", roles: "", createdAt: "2025-09-03", status: "Active" },
  { id: "5", name: "Cameron Reed", email: "cameron.reed@example.com", userType: "Account", roles: "Dispatcher", createdAt: "2025-09-10", status: "Inactive" },
  { id: "6", name: "Riley Chen", email: "riley.chen@example.com", userType: "Account", roles: "Flight Attendant", createdAt: "2025-09-12", status: "Active" },
  { id: "7", name: "Jamie Patel", email: "jamie.patel@example.com", userType: "Account", roles: "Technician", createdAt: "2025-09-18", status: "Inactive" },
];
