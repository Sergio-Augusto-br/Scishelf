import { ScientificDocument } from '../domain/scientific-document.js';

export function toDocumentResponse(document: ScientificDocument) {
  const { _id, authors, fileId, ...fields } = document;
  delete fields.folderRevision;
  delete fields.citationRevision;
  return {
    ...fields,
    id: _id.toHexString(),
    revision: document.revision ?? 0,
    authors: authors.map((author) => ({
      ...author,
      authorId: author.authorId?.toHexString() ?? null,
    })),
    ...(fileId ? { fileId: fileId.toHexString() } : {}),
  };
}
