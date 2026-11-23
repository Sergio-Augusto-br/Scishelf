import { Injectable, NotFoundException } from '@nestjs/common';
import { ObjectId } from 'mongodb';
import { AuthorsService } from '../authors/authors.service.js';
import { CitationSnapshot } from '../citations/citation.js';
import { catalogVisibility } from '../documents/domain/scientific-document.js';
import { NetworkDocument, SearchRepository } from './search.repository.js';

const DOCUMENT_LIMIT = 1000;
const PER_NODE = 2000;
const PER_LEVEL = 20_000;
const TOTAL_EDGES = 50_000;
const NETWORK_TIME = 5000;

export type TruncationReason =
  | 'deadline'
  | 'document_limit'
  | 'node_edge_limit'
  | 'level_edge_limit'
  | 'total_edge_limit'
  | 'result_limit';

export interface DocumentNode {
  id: string;
  title?: string;
  distance: number;
  historical: boolean;
}

export interface CitationNetwork {
  nodes: DocumentNode[];
  edges: Array<{ from: string; to: string }>;
  terminals: Array<{
    id: string;
    snapshot: CitationSnapshot;
    historicalDocumentId?: string;
  }>;
  examinedEdges: number;
  truncated: boolean;
  reason?: TruncationReason;
  lastCompletedDepth: number;
}

@Injectable()
export class SearchService {
  constructor(
    private readonly repository: SearchRepository,
    private readonly authors: AuthorsService,
  ) {}

  async citingDocument(
    id: ObjectId,
    historical: boolean,
    clientSignal?: AbortSignal,
  ): Promise<CitationNetwork> {
    const signal = queryDeadline(clientSignal);
    const graph = emptyGraph();
    try {
      const [root] = await this.repository.documents(
        { _id: id, ...this.repository.eligible(historical) },
        1,
        signal,
      );
      if (!root)
        throw new NotFoundException('Documento elegível não encontrado');
      await this.expand([root], 1, historical, graph, signal);
      if (!graph.truncated) {
        const outgoing = await this.repository.outgoing(id, 201, signal);
        const ids = outgoing.flatMap(({ citedDocumentId }) =>
          citedDocumentId ? [citedDocumentId] : [],
        );
        const accessible = ids.length
          ? await this.repository.documents(
              { _id: { $in: ids }, ...this.repository.eligible(true) },
              ids.length,
              signal,
            )
          : [];
        const byId = new Map(
          accessible.map((item) => [item._id.toHexString(), item]),
        );
        for (const citation of outgoing.slice(0, 200)) {
          const targetId = citation.citedDocumentId?.toHexString();
          if (targetId && !byId.get(targetId)?.deletedAt) continue;
          graph.terminals.push({
            id: citation._id.toHexString(),
            snapshot: citation.snapshot,
            ...(targetId ? { historicalDocumentId: targetId } : {}),
          });
        }
        if (outgoing.length > 200) truncate(graph, 'result_limit');
      }
    } catch (error: unknown) {
      if (!signal.aborted) throw error;
      truncate(graph, 'deadline');
    }
    return graph;
  }

  async citingAuthor(
    id: ObjectId,
    historical: boolean,
    depth: number,
    clientSignal?: AbortSignal,
  ): Promise<CitationNetwork> {
    const signal = queryDeadline(clientSignal);
    const graph = emptyGraph();
    try {
      const author = await this.authors.findById(id, signal);
      if (!author) throw new NotFoundException('Autor não encontrado');
      const roots = await this.repository.documents(
        {
          'authors.authorId': id,
          ...this.repository.eligible(historical),
        },
        DOCUMENT_LIMIT + 1,
        signal,
      );
      await this.expand(roots, depth, historical, graph, signal);
    } catch (error: unknown) {
      if (!signal.aborted) throw error;
      truncate(graph, 'deadline');
    }
    return graph;
  }

  async coauthors(id: ObjectId, clientSignal?: AbortSignal) {
    const signal = queryDeadline(clientSignal);
    const coauthors = new Map<
      string,
      { id: string; name: string; works: Array<{ id: string; title?: string }> }
    >();
    let reason: TruncationReason | undefined;
    let count = 0;
    try {
      const author = await this.authors.findById(id, signal);
      if (!author) throw new NotFoundException('Autor não encontrado');
      const works = await this.repository.documents(
        { ...catalogVisibility, 'authors.authorId': id },
        DOCUMENT_LIMIT + 1,
        signal,
      );
      if (works.length > DOCUMENT_LIMIT) reason = 'document_limit';
      outer: for (const work of works.slice(0, DOCUMENT_LIMIT)) {
        const seen = new Set<string>();
        for (const item of work.authors) {
          const key = item.authorId?.toHexString();
          if (!key || item.authorId?.equals(id) || seen.has(key)) continue;
          if (
            ++count > 10_000 ||
            (!coauthors.has(key) && coauthors.size === DOCUMENT_LIMIT)
          ) {
            reason = 'result_limit';
            break outer;
          }
          seen.add(key);
          const coauthor = coauthors.get(key) ?? {
            id: key,
            name: item.nameSnapshot,
            works: [],
          };
          coauthor.works.push({
            id: work._id.toHexString(),
            title: work.title,
          });
          coauthors.set(key, coauthor);
        }
      }
    } catch (error: unknown) {
      if (!signal.aborted) throw error;
      reason = 'deadline';
    }
    return { items: [...coauthors.values()], truncated: !!reason, reason };
  }

  private async expand(
    roots: NetworkDocument[],
    depth: number,
    historical: boolean,
    graph: CitationNetwork,
    signal: AbortSignal,
  ): Promise<void> {
    const visited = new Map<string, number>();
    let frontier = roots.slice(0, DOCUMENT_LIMIT);
    for (const root of frontier) {
      graph.nodes.push(toNode(root, 0));
      visited.set(root._id.toHexString(), 0);
    }
    if (roots.length > DOCUMENT_LIMIT) return truncate(graph, 'document_limit');

    for (let distance = 1; frontier.length && distance <= depth; distance++) {
      const next: NetworkDocument[] = [];
      let levelEdges = 0;
      for (const target of frontier) {
        signal.throwIfAborted();
        const totalRemaining = TOTAL_EDGES - graph.examinedEdges;
        const levelRemaining = PER_LEVEL - levelEdges;
        const budget = Math.min(PER_NODE, totalRemaining, levelRemaining);
        const incoming = await this.repository.incoming(
          target._id,
          budget,
          signal,
        );
        graph.examinedEdges += incoming.length;
        levelEdges += incoming.length;
        const eligible = incoming.length
          ? await this.repository.documents(
              {
                ...this.repository.eligible(historical),
                _id: {
                  $in: incoming.map(({ citingDocumentId }) => citingDocumentId),
                },
              },
              incoming.length,
              signal,
            )
          : [];
        const byId = new Map(
          eligible.map((item) => [item._id.toHexString(), item]),
        );
        for (const { citingDocumentId } of incoming) {
          const from = citingDocumentId.toHexString();
          const document = byId.get(from);
          if (!document || visited.get(from) === 0) continue;
          if (!visited.has(from)) {
            if (graph.nodes.length === DOCUMENT_LIMIT)
              return truncate(graph, 'document_limit');
            visited.set(from, distance);
            graph.nodes.push(toNode(document, distance));
            if (!document.deletedAt) next.push(document);
          }
          graph.edges.push({ from, to: target._id.toHexString() });
          if (graph.nodes.length === DOCUMENT_LIMIT)
            return truncate(graph, 'document_limit');
        }
        if (incoming.length === budget) {
          if (budget === totalRemaining)
            return truncate(graph, 'total_edge_limit');
          if (budget === levelRemaining)
            return truncate(graph, 'level_edge_limit');
          return truncate(graph, 'node_edge_limit');
        }
      }
      graph.lastCompletedDepth = distance;
      frontier = next;
    }
  }
}

function emptyGraph(): CitationNetwork {
  return {
    nodes: [],
    edges: [],
    terminals: [],
    examinedEdges: 0,
    truncated: false,
    lastCompletedDepth: 0,
  };
}

function toNode(document: NetworkDocument, distance: number): DocumentNode {
  return {
    id: document._id.toHexString(),
    title: document.title,
    distance,
    historical: !!document.deletedAt,
  };
}

function truncate(graph: CitationNetwork, reason: TruncationReason): void {
  graph.truncated = true;
  graph.reason = reason;
}

function queryDeadline(clientSignal?: AbortSignal): AbortSignal {
  const deadline = AbortSignal.timeout(NETWORK_TIME);
  return clientSignal ? AbortSignal.any([deadline, clientSignal]) : deadline;
}
