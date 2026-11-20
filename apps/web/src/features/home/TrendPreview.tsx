import { useLocale } from "../../i18n/index.ts";
import { Line, LineChart, ResponsiveContainer, YAxis } from "recharts";
import type { DashboardToday } from "@poshan/shared";
export default function TrendPreview({
  data,
}: {
  data: DashboardToday["trend"];
}) {
  useLocale();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data}>
        <YAxis hide domain={["dataMin - 0.5", "dataMax + 0.5"]} />
        <Line
          type="monotone"
          dataKey="trendKg"
          stroke="var(--color-preview-trend)"
          strokeWidth={3}
          dot={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
