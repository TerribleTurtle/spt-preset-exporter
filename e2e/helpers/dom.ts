import { readFile } from 'node:fs/promises';
import type { Download, Page } from '@playwright/test';

export function parseJsonUnknown(text: string): unknown {
  return JSON.parse(text);
}

export function isJsonRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function asJsonRecord(value: unknown, label = 'value'): Record<string, unknown> {
  if (!isJsonRecord(value)) {
    throw new Error(`Expected ${label} to be a JSON object`);
  }
  return value;
}

export function asJsonArray(value: unknown, label = 'value'): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`Expected ${label} to be a JSON array`);
  }
  return value;
}

export function getStringField(obj: Record<string, unknown>, key: string): string {
  const value = obj[key];
  if (typeof value !== 'string') {
    throw new Error(`Expected string field "${key}"`);
  }
  return value;
}

export function getNumberField(obj: Record<string, unknown>, key: string): number {
  const value = obj[key];
  if (typeof value !== 'number') {
    throw new Error(`Expected number field "${key}"`);
  }
  return value;
}

export function getBooleanField(obj: Record<string, unknown>, key: string): boolean {
  const value = obj[key];
  if (typeof value !== 'boolean') {
    throw new Error(`Expected boolean field "${key}"`);
  }
  return value;
}

export interface SyntheticFilePayload {
  readonly name: string;
  readonly content: string;
  readonly mimeType?: string;
}

export async function dispatchDragEventWithFile(
  page: Page,
  eventType: 'dragover' | 'drop',
  file: SyntheticFilePayload,
  targetSelector = 'main',
): Promise<void> {
  await page.evaluate(
    ({ selector, type, payload }) => {
      const target = document.querySelector(selector);
      if (target === null) {
        throw new Error(`Drag target "${selector}" not found`);
      }

      const dataTransfer = new DataTransfer();
      const syntheticFile = new File([payload.content], payload.name, {
        type: payload.mimeType ?? 'application/json',
      });
      dataTransfer.items.add(syntheticFile);

      const event = new DragEvent(type, {
        bubbles: true,
        cancelable: true,
        dataTransfer,
      });
      target.dispatchEvent(event);
    },
    { selector: targetSelector, type: eventType, payload: file },
  );
}

export async function readDownloadBytes(download: Download): Promise<Uint8Array> {
  const filePath = await download.path();
  const buffer = await readFile(filePath);
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
}

export async function readDownloadText(download: Download): Promise<string> {
  const filePath = await download.path();
  return readFile(filePath, 'utf8');
}
