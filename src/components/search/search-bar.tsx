"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import type React from "react";
import { useState } from "react";
import { Input } from "@/components/ui/input";

interface SearchBarProps {
  initialQuery?: string;
  /** Tag slug to keep applied while searching, if any. */
  tag?: string | null;
  className?: string;
  autoFocus?: boolean;
}

export default function SearchBar({
  initialQuery = "",
  tag = null,
  className,
  autoFocus = false,
}: SearchBarProps) {
  const [query, setQuery] = useState(initialQuery);
  const router = useRouter();

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    const params = new URLSearchParams({ q: trimmed });
    if (tag) params.set("tag", tag);
    router.push(`/search?${params.toString()}`);
  };

  return (
    <form onSubmit={handleSubmit} className={className} aria-label="Search">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          name="q"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search articles..."
          aria-label="Search articles"
          autoFocus={autoFocus}
          className="pl-8"
        />
      </div>
    </form>
  );
}
