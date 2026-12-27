import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

const cardOutline = "M8 27 46 6Q53 2 63 3L109 10Q119 11 122 19L133 44Q137 51 129 55L91 76Q85 80 75 78L28 71Q18 70 15 63L4 38Q1 31 8 27Z";

function EmptyStateIllustration({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 138 130"
      className="mb-7 w-24 text-foreground/80 sm:mb-8 sm:w-[104px]"
      fill="var(--surface)"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={cardOutline} transform="translate(0 48)" />
      {[36, 24, 12].map((offset) => (
        <path
          key={offset}
          d={cardOutline}
          transform={`translate(6 ${offset}) scale(.915 1)`}
          strokeOpacity=".42"
        />
      ))}
      <path
        d="M4 38v46M16 64v47M85 78v47M134 49v46"
        strokeDasharray="1.5 7"
        strokeOpacity=".75"
      />
      <path d={cardOutline} />
      <g transform="matrix(1 -.27 .29 .69 68 40)" className="text-muted/75">
        <Icon x={-20} y={-20} size={40} strokeWidth={2.4} />
      </g>
    </svg>
  );
}

type EmptyStateProps = {
  icon: LucideIcon;
  title: string;
  description: string;
  headingId?: string;
  children?: ReactNode;
};

export function EmptyState({ icon, title, description, headingId, children }: EmptyStateProps) {
  const Heading = headingId ? "h1" : "h2";

  return (
    <div className="grid flex-1 place-items-center px-2 py-2 sm:py-6">
      <div className="w-full max-w-[360px] text-left">
        <EmptyStateIllustration icon={icon} />
        <div role="status">
          <Heading id={headingId} className="text-lg leading-6 font-semibold tracking-[-0.01em] text-foreground">
            {title}
          </Heading>
          <p className="mt-2.5 text-[15px] leading-[22px] text-pretty text-(--home-secondary)">{description}</p>
        </div>
        {children && <div className="mt-7">{children}</div>}
      </div>
    </div>
  );
}
