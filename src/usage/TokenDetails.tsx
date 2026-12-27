import { useMetrics } from "./metrics";
import type { Totals } from "./totals";

export function TokenDetails({ stats }: { stats: Totals }) {
  const { copy, format } = useMetrics();
  if (stats.tokens === null) return null;
  const { input, output, audioInput, audioOutput, cached, cacheWrite } = stats.counts;
  // Responses aggregates media into the input count without a modality breakdown.
  const split = !stats.reviews;
  return (
    <details className="usage-tokens">
      <summary>{copy.reported}</summary>
      <table>
        <caption className="sr-only">{copy.reported}</caption>
        <thead>
          <tr>
            <th>{copy.metrics.tokens}</th>
            {split && <th>{copy.text}</th>}
            {split && <th>{copy.audio}</th>}
            <th>{copy.total}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{copy.input}</th>
            {split && <td>{format.number(input - audioInput)}</td>}
            {split && <td>{format.number(audioInput)}</td>}
            <td>{format.number(input)}</td>
          </tr>
          <tr>
            <th scope="row">{copy.output}</th>
            {split && <td>{format.number(output - audioOutput)}</td>}
            {split && <td>{format.number(audioOutput)}</td>}
            <td>{format.number(output)}</td>
          </tr>
        </tbody>
        {(cached > 0 || cacheWrite > 0 || stats.counted < stats.requests) && (
          <tfoot>
            <tr>
              <td colSpan={split ? 4 : 2} className="hint">
                {cached > 0 && copy.cached(cached)} {cacheWrite > 0 && copy.cacheWrites(cacheWrite)}{" "}
                {stats.counted < stats.requests &&
                  (split ? copy.missingCounts : copy.unknownTokens)}
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </details>
  );
}
