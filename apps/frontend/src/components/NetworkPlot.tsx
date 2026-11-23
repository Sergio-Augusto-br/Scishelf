import { useEffect, useRef } from 'react';
import type { NetworkGraph, NetworkNode } from '../api/networks';

const truncationLabels: Record<string, string> = {
  deadline: 'tempo máximo atingido',
  document_limit: 'limite de documentos atingido',
  node_edge_limit: 'limite de arestas por documento atingido',
  level_edge_limit: 'limite de arestas por nível atingido',
  total_edge_limit: 'limite total de arestas atingido',
  result_limit: 'limite de resultados atingido',
};

export function TruncationNotice({
  reason,
  depth,
}: {
  reason?: string;
  depth?: number;
}) {
  return (
    <p className="alert alert-warning alert-soft" role="status">
      Resultado parcial ·{' '}
      {reason ? (truncationLabels[reason] ?? reason) : 'limite atingido'}
      {depth !== undefined ? `. Última profundidade concluída: ${depth}.` : '.'}
    </p>
  );
}

export function CitationNetwork({ network }: { network: NetworkGraph }) {
  const nodeById = new Map(network.nodes.map((node) => [node.id, node]));
  return (
    <div className="grid gap-3">
      {network.truncated && (
        <TruncationNotice
          reason={network.reason}
          depth={network.lastCompletedDepth}
        />
      )}
      {network.nodes.length === 0 && <p>Nenhuma obra elegível encontrada.</p>}
      {network.nodes.length > 0 && (
        <>
          <NetworkPlot
            label="Grafo de citações. As setas apontam da obra que cita para a obra citada."
            nodes={network.nodes}
            edges={network.edges}
          />
          <details>
            <summary className="cursor-pointer">
              Obras e distâncias ({network.nodes.length})
            </summary>
            <ul className="grid gap-1 px-4 py-2">
              {network.nodes.map((node) => (
                <li key={node.id}>
                  <a className="link" href={nodeHref(node)}>
                    {node.title ?? 'Documento sem título'}
                  </a>{' '}
                  · Distância {node.distance}
                  {node.historical ? ' · Histórico' : ''}
                </li>
              ))}
            </ul>
          </details>
          <details>
            <summary className="cursor-pointer">
              Relações de citação ({network.edges.length})
            </summary>
            <ul className="grid gap-1 px-4 py-2">
              {network.edges.map(({ from, to }) => (
                <li key={`${from}-${to}`}>
                  {nodeById.get(from)?.title ?? from} →{' '}
                  {nodeById.get(to)?.title ?? to}
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
      {!!network.terminals.length && (
        <div>
          <h4 className="font-semibold">Referências externas e históricas</h4>
          <ul className="grid gap-2">
            {network.terminals.map(({ id, snapshot, historicalDocumentId }) => (
              <li key={id}>
                {historicalDocumentId ? (
                  <a className="link" href={`#history/${historicalDocumentId}`}>
                    {snapshot.title ??
                      snapshot.rawReference ??
                      'Obra histórica'}
                  </a>
                ) : (
                  <span>
                    {snapshot.title ?? snapshot.rawReference} · Externa ou sem
                    destino
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function nodeHref(node: NetworkNode) {
  return `#${node.historical ? 'history' : 'documents'}/${node.id}`;
}

export function NetworkPlot({
  label,
  nodes,
  edges,
}: {
  label: string;
  nodes: NetworkNode[];
  edges: NetworkGraph['edges'];
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const layers = new Map<number, NetworkNode[]>();
  for (const node of nodes) {
    const layer = layers.get(node.distance) ?? [];
    layer.push(node);
    layers.set(node.distance, layer);
  }
  const width = Math.max(480, layers.size * 240);
  const height = Math.min(
    2200,
    80 +
      28 * Math.max(1, ...Array.from(layers.values(), ({ length }) => length)),
  );
  const layout = Array.from(layers).sort(([a], [b]) => a - b);

  useEffect(() => {
    const surface = canvas.current;
    const context = surface?.getContext('2d');
    if (!surface || !context) return;
    const colors = getComputedStyle(surface);
    const layoutWidth = width / layout.length;
    const points = new Map<string, { x: number; y: number }>();
    context.clearRect(0, 0, width, height);
    context.font = '12px system-ui, sans-serif';
    context.lineWidth = 1;
    context.fillStyle = colors.getPropertyValue('--color-base-content').trim();
    layout.forEach(([distance, layer], column) => {
      const x = layoutWidth * column + 28;
      context.fillText(
        distance === 0 ? 'Origem' : `Distância ${distance}`,
        x,
        24,
      );
      const step = (height - 62) / Math.max(layer.length, 1);
      layer.forEach((node, row) =>
        points.set(node.id, { x, y: 40 + step * (row + 0.5) }),
      );
    });
    context.strokeStyle = colors
      .getPropertyValue('--color-base-content')
      .trim();
    context.globalAlpha = 0.24;
    context.beginPath();
    for (const edge of edges) {
      const from = points.get(edge.from);
      const to = points.get(edge.to);
      if (!from || !to) continue;
      const angle = Math.atan2(to.y - from.y, to.x - from.x);
      const x = to.x - 6 * Math.cos(angle);
      const y = to.y - 6 * Math.sin(angle);
      context.moveTo(from.x, from.y);
      context.lineTo(x, y);
      context.lineTo(
        x - 6 * Math.cos(angle - 0.5),
        y - 6 * Math.sin(angle - 0.5),
      );
      context.moveTo(x, y);
      context.lineTo(
        x - 6 * Math.cos(angle + 0.5),
        y - 6 * Math.sin(angle + 0.5),
      );
    }
    context.stroke();
    context.globalAlpha = 1;
    layout.forEach(([, layer]) => {
      const showTitles = layer.length <= (height - 62) / 16;
      for (const node of layer) {
        const point = points.get(node.id);
        if (!point) continue;
        context.fillStyle = colors
          .getPropertyValue(
            node.historical ? '--color-warning' : '--color-primary',
          )
          .trim();
        context.beginPath();
        context.arc(point.x, point.y, 4, 0, 2 * Math.PI);
        context.fill();
        if (showTitles) {
          context.fillStyle = colors
            .getPropertyValue('--color-base-content')
            .trim();
          const title = node.title ?? 'Sem título';
          context.fillText(
            title.length > 26 ? title.slice(0, 25) + '…' : title,
            point.x + 10,
            point.y + 4,
            layoutWidth - 36,
          );
        }
      }
    });
  }, [layout, edges, width, height]);

  return (
    <div className="max-h-[34rem] overflow-auto rounded-box border border-base-300 bg-base-200">
      <canvas
        aria-label={label}
        role="img"
        ref={canvas}
        width={width}
        height={height}
      />
    </div>
  );
}
