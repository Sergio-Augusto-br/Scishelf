import { MongoClient } from 'mongodb';

const uri = process.env.MONGODB_URI;
const databaseName = process.env.MONGODB_DATABASE;

if (!uri || !databaseName) {
  throw new Error('Defina MONGODB_URI e MONGODB_DATABASE');
}

const client = new MongoClient(uri, { appName: 'SciShelf index management' });

try {
  await client.connect();
  const database = client.db(databaseName);
  const documents = database.collection('scientific_documents');
  const authors = database.collection('authors');

  const indexNames = [];
  indexNames.push(
    await documents.createIndex(
      { 'authors.authorId': 1 },
      { name: 'I04_documents_author_id' },
    ),
  );
  indexNames.push(
    await documents.createIndex(
      { normalizedDoi: 1 },
      {
        name: 'I06_documents_normalized_doi_unique',
        unique: true,
        partialFilterExpression: { normalizedDoi: { $type: 'string' } },
      },
    ),
  );
  indexNames.push(
    await documents.createIndex(
      {
        validationStatus: 1,
        visibility: 1,
        deletedAt: 1,
        documentType: 1,
        year: -1,
        _id: 1,
      },
      { name: 'I07_documents_catalog' },
    ),
  );
  indexNames.push(
    await documents.createIndex(
      { title: 'text', 'metadata.keywords': 'text' },
      {
        name: 'I08_documents_bibliographic_text',
        default_language: 'none',
      },
    ),
  );
  indexNames.push(
    await authors.createIndex(
      { canonicalName: 1 },
      {
        name: 'I13_authors_canonical_name',
        collation: { locale: 'pt', strength: 2 },
      },
    ),
  );

  indexNames.push(
    await database
      .collection('citations')
      .createIndex(
        { citedDocumentId: 1, _id: 1 },
        { name: 'I01_citations_target' },
      ),
    await database
      .collection('citations')
      .createIndex(
        { citingDocumentId: 1, _id: -1 },
        { name: 'I02_citations_source' },
      ),
    await database.collection('citations').createIndex(
      { citingDocumentId: 1, citedDocumentId: 1 },
      {
        name: 'I03_citations_document_pair_unique',
        unique: true,
        partialFilterExpression: { citedDocumentId: { $type: 'objectId' } },
      },
    ),
    await database
      .collection('citation_candidates')
      .createIndex(
        { citingDocumentId: 1, status: 1, _id: -1 },
        { name: 'I05_candidates_document_status' },
      ),
    await database
      .collection('citation_candidates')
      .createIndex(
        { citingDocumentId: 1, _id: -1 },
        { name: 'candidates_document_history' },
      ),
    await database
      .collection('folder_documents')
      .createIndex(
        { folderId: 1, documentId: 1 },
        { name: 'I09_folder_document_pair_unique', unique: true },
      ),
    await database
      .collection('folder_documents')
      .createIndex({ documentId: 1 }, { name: 'I10_folder_links_document' }),
    await documents.createIndex({ fileId: 1 }, { name: 'I11_documents_file' }),
    await documents.createIndex(
      { contentHash: 1 },
      { name: 'I12_documents_content_hash' },
    ),
    await documents.createIndex(
      { storageStatus: 1, 'fileOperation.nextAttemptAt': 1 },
      { name: 'documents_file_recovery_schedule' },
    ),
  );

  console.log(`Índices verificados: ${indexNames.join(', ')}`);
} finally {
  await client.close();
}
