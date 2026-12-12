import { api } from '@/api/client';

export type FilePurpose = 'product_image' | 'logo' | 'spreadsheet' | 'invoice' | 'document';

export interface UploadedFile {
  id: string;
  objectKey: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
  publicUrl?: string;
}

export const fileService = {
  upload(file: File, purpose: FilePurpose) {
    const form = new FormData();
    form.append('file', file);
    form.append('purpose', purpose);
    return api<UploadedFile>('POST', '/files', form);
  },
};
