export type Account = {
  id: string;
  company: string;
  contactName: string;
  email: string;
  accountType: "Company" | "Person" | "—";
  createdAt: string;
  status: "Active" | "Inactive";
};

export const sampleAccounts: readonly Account[] = [
  {
    id: "1",
    company: "Aerojet",
    contactName: "Jordan Lee",
    email: "jordan.lee@example.com",
    accountType: "Company",
    createdAt: "2025-08-26",
    status: "Active",
  },
  {
    id: "2",
    company: "Blue Horizon Aviation",
    contactName: "Casey Brooks",
    email: "casey.brooks@example.com",
    accountType: "Company",
    createdAt: "2025-08-12",
    status: "Active",
  },
  {
    id: "3",
    company: "Summit Flight Services",
    contactName: "Morgan Taylor",
    email: "morgan.taylor@example.com",
    accountType: "Company",
    createdAt: "2025-08-13",
    status: "Inactive",
  },
];
