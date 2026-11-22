import { ObjectId } from 'mongodb';

export interface Folder {
  _id: ObjectId;
  title: string;
  description?: string;
  createdAt: Date;
  updatedAt: Date;
}
