import { CalendarDays, ReceiptText, Wrench } from "lucide-react";

export const examples = [
  {
    icon: CalendarDays,
    title: "Review the schedule",
    description: "See upcoming flights and departure times.",
    prompt: "Show me this week’s flights by aircraft, including departure times and destinations.",
  },
  {
    icon: Wrench,
    title: "Check maintenance",
    description: "Find inspections and service due soon.",
    prompt: "Which aircraft have inspections or maintenance due in the next 30 days?",
  },
  {
    icon: ReceiptText,
    title: "Summarize expenses",
    description: "Break down monthly costs by aircraft.",
    prompt: "Summarize this month’s expenses by aircraft and show fuel costs separately.",
  },
];
