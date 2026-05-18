import * as vscode from "vscode";

export interface FileGroup {
  id: string;
  name: string;
  files: string[];
}

const STORAGE_KEY = "fileGrouper.groups.v1";

export class GroupStore {
  private _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChange = this._onDidChange.event;

  constructor(private readonly memento: vscode.Memento) {}

  list(): FileGroup[] {
    return this.memento.get<FileGroup[]>(STORAGE_KEY, []);
  }

  get(id: string): FileGroup | undefined {
    return this.list().find((g) => g.id === id);
  }

  async create(name: string, files: string[] = []): Promise<FileGroup> {
    const group: FileGroup = { id: cryptoRandomId(), name, files };
    const groups = [...this.list(), group];
    await this.persist(groups);
    return group;
  }

  async rename(id: string, name: string): Promise<void> {
    const groups = this.list().map((g) => (g.id === id ? { ...g, name } : g));
    await this.persist(groups);
  }

  async delete(id: string): Promise<void> {
    await this.persist(this.list().filter((g) => g.id !== id));
  }

  async addFile(id: string, file: string): Promise<void> {
    const groups = this.list().map((g) => {
      if (g.id !== id) return g;
      if (g.files.includes(file)) return g;
      return { ...g, files: [...g.files, file] };
    });
    await this.persist(groups);
  }

  async removeFile(id: string, file: string): Promise<void> {
    const groups = this.list().map((g) =>
      g.id === id ? { ...g, files: g.files.filter((f) => f !== file) } : g,
    );
    await this.persist(groups);
  }

  async moveFile(id: string, file: string, delta: -1 | 1): Promise<void> {
    const groups = this.list().map((g) => {
      if (g.id !== id) return g;
      const idx = g.files.indexOf(file);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= g.files.length) return g;
      const files = [...g.files];
      [files[idx], files[target]] = [files[target], files[idx]];
      return { ...g, files };
    });
    await this.persist(groups);
  }

  private async persist(groups: FileGroup[]): Promise<void> {
    await this.memento.update(STORAGE_KEY, groups);
    this._onDidChange.fire();
  }
}

function cryptoRandomId(): string {
  return (
    Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
  );
}
