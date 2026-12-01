import { useEffect, useState } from "react";
import { measureClientNetwork } from "./clientNetwork";

export default function VisitorNetworkBadge({ endpoint, className }) {
  const [network, setNetwork] = useState({ addressLabel:"访客", regionLabel:"访客", ipMasked:"", latencyMs:null });
  useEffect(() => {
    let active;
    const load = async () => {
      active?.abort();
      const request = new AbortController();
      active = request;
      try {
        const next = await measureClientNetwork(endpoint, { signal:request.signal });
        if (!request.signal.aborted) setNetwork(next);
      } catch {
        if (!request.signal.aborted) setNetwork(current => ({...current, latencyMs:null}));
      }
    };
    load();
    const timer = window.setInterval(load, 30000);
    return () => {
      window.clearInterval(timer);
      active.abort();
    };
  }, [endpoint]);
  const latency = network.latencyMs === null ? "--ms" : `${network.latencyMs}ms`;
  const title = network.ipMasked
    ? `${network.regionLabel} · ${latency} · IP ${network.ipMasked}`
    : `${network.addressLabel} · ${latency}`;
  return (
    <span className={`visitor-network-badge ${className}`} title={title} aria-label={title}>
      <span className="visitor-network-chip visitor-network-chip--address">
        <span className="visitor-network-dot" aria-hidden="true" /><span>{network.addressLabel}</span>
      </span>
      <span className="visitor-network-chip visitor-network-chip--latency">{latency}</span>
    </span>
  );
}
