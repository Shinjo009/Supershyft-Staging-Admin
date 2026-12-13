import { useEffect, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { ConsoleLayout } from "../../layouts/ConsoleLayout";
import { consoleApi, engagementsApi } from "../../lib/api";
import { EngagementConsolePage } from "./EngagementConsolePage";

function EngagementConsoleByCodeResolver({ engagementCode }: { engagementCode: string }) {
  const [resolvedId, setResolvedId] = useState<number | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    const needle = engagementCode.toLowerCase();

    // Resolve the code directly; fall back to paging the console list (it used to read page 1 only,
    // so any engagement past the first page bounced back to the list).
    const resolve = async (): Promise<number | null> => {
      try {
        const res = await engagementsApi.getByCode(engagementCode);
        const id = Number(res.data.data?.engagement_id);
        if (id > 0) return id;
      } catch {
        // fall through to the console list (console-only users may not read the admin route)
      }
      const limit = 100;
      for (let page = 1; page <= 50; page += 1) {
        const res = await consoleApi.listEngagements({ page, limit });
        const rows = res.data.data ?? [];
        const match = rows.find((eng) => (eng.engagement_code ?? "").trim().toLowerCase() === needle);
        if (match) return match.engagement_id;
        const total = Number(res.data.meta?.total ?? 0);
        if (rows.length < limit || page * limit >= total) break;
      }
      return null;
    };

    resolve()
      .then((id) => {
        if (!cancelled) setResolvedId(id);
      })
      .catch(() => {
        if (!cancelled) setResolvedId(null);
      });

    return () => {
      cancelled = true;
    };
  }, [engagementCode]);

  if (resolvedId === undefined) {
    return (
      <ConsoleLayout>
        <div className="flex items-center justify-center min-h-[50vh]">
          <Loader2 className="w-6 h-6 animate-spin text-zinc-400" aria-hidden />
        </div>
      </ConsoleLayout>
    );
  }

  if (resolvedId == null) {
    return <Navigate to="/engagements/console" replace />;
  }

  return <EngagementConsolePage engagementId={resolvedId} />;
}

export function EngagementConsoleByCodePage() {
  const { engagementCode: engagementCodeParam } = useParams<{ engagementCode: string }>();
  const trimmedCode = (engagementCodeParam ?? "").trim();

  if (!trimmedCode) {
    return <Navigate to="/engagements/console" replace />;
  }

  return <EngagementConsoleByCodeResolver key={trimmedCode} engagementCode={trimmedCode} />;
}