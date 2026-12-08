import { errorText, type Backend } from './backend';
import { occurrencesBetween, parseFeed, type ParsedFeed } from './ical';
import type { AgendaItem, AppConfig } from './types';

export interface FeedIssue {
  feedId: string;
  name: string;
  error: string;
  /** Vrai si une copie locale plus ancienne est affichée malgré l'erreur. */
  fromCache: boolean;
}

interface FeedStatus {
  error: string | null;
  fromCache: boolean;
}

/** Garde les agendas lus en mémoire ; ne relit un agenda que si son contenu a changé. */
export class FeedStore {
  private readonly backend: Backend;
  private readonly parsed = new Map<string, { body: string; feed: ParsedFeed }>();
  private readonly status = new Map<string, FeedStatus>();

  constructor(backend: Backend) {
    this.backend = backend;
  }

  async syncAll(config: AppConfig): Promise<void> {
    const known = new Set(config.feeds.map((feed) => feed.id));
    for (const id of [...this.parsed.keys()]) {
      if (!known.has(id)) this.parsed.delete(id);
    }
    for (const id of [...this.status.keys()]) {
      if (!known.has(id)) this.status.delete(id);
    }
    await Promise.all(config.feeds.filter((feed) => feed.enabled).map((feed) => this.syncOne(feed.id)));
  }

  private async syncOne(id: string): Promise<void> {
    try {
      const result = await this.backend.syncFeed(id);
      let error = result.error;
      if (result.body) {
        const previous = this.parsed.get(id);
        if (!previous || previous.body !== result.body) {
          try {
            this.parsed.set(id, { body: result.body, feed: parseFeed(result.body) });
          } catch {
            error ??= 'Agenda illisible (format iCal invalide)';
          }
        }
      }
      this.status.set(id, { error, fromCache: result.fromCache });
    } catch (e) {
      this.status.set(id, { error: errorText(e), fromCache: this.parsed.has(id) });
    }
  }

  itemsFor(config: AppConfig, start: number, end: number): AgendaItem[] {
    const items: AgendaItem[] = [];
    for (const feed of config.feeds) {
      if (!feed.enabled) continue;
      const entry = this.parsed.get(feed.id);
      if (!entry) continue;
      for (const occurrence of occurrencesBetween(entry.feed, start, end, { hideDeclined: config.hideDeclined })) {
        items.push({ ...occurrence, feedId: feed.id, feedName: feed.name, color: feed.color });
      }
    }
    return items;
  }

  issues(config: AppConfig): FeedIssue[] {
    const issues: FeedIssue[] = [];
    for (const feed of config.feeds) {
      if (!feed.enabled) continue;
      const status = this.status.get(feed.id);
      if (status?.error) {
        issues.push({ feedId: feed.id, name: feed.name, error: status.error, fromCache: status.fromCache });
      }
    }
    return issues;
  }
}
