"use client";

import Image from "next/image";
import { useState } from "react";
import { Brand } from "@/shared/ui/brand";

export function AccountBrand({ logoUrl, name }: { logoUrl?: string; name?: string }) {
  const [failedUrl, setFailedUrl] = useState<string>();

  if (!logoUrl || failedUrl === logoUrl) {
    return <Brand compact />;
  }

  return (
    <Image
      src={logoUrl}
      alt={name ?? "Account logo"}
      width={172}
      height={28}
      unoptimized
      className="h-7 w-auto max-w-[172px] object-contain object-left"
      onError={() => setFailedUrl(logoUrl)}
    />
  );
}
