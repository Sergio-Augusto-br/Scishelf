import { ObjectId } from 'mongodb';

export enum AuthorEntityType {
  Person = 'person',
  Organization = 'organization',
}

export interface Author {
  _id: ObjectId;
  canonicalName: string;
  entityType: AuthorEntityType;
  nameVariants?: string[];
  orcid?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthorReferenceInput {
  authorId?: string;
  name: string;
  entityType: AuthorEntityType;
}
