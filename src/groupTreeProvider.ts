import * as path from "path";
import * as vscode from "vscode";
import { FileGroup, GroupStore } from "./groupStore";

export type GroupTreeItem = GroupNode | FileNode;

export class GroupNode extends vscode.TreeItem {
  readonly kind = "group" as const;
  constructor(readonly group: FileGroup) {
    super(group.name, vscode.TreeItemCollapsibleState.Expanded);
    this.id = `group:${group.id}`;
    this.contextValue = "group";
    this.description = `${group.files.length} file${group.files.length === 1 ? "" : "s"}`;
    this.iconPath = new vscode.ThemeIcon("folder-library");
    this.tooltip = `${group.name}\n${group.files.length} files`;
  }
}

export class FileNode extends vscode.TreeItem {
  readonly kind = "file" as const;
  constructor(readonly groupId: string, readonly file: string) {
    super(path.basename(file), vscode.TreeItemCollapsibleState.None);
    this.id = `file:${groupId}:${file}`;
    this.contextValue = "file";
    this.resourceUri = resolveUri(file);
    this.description = path.dirname(file) === "." ? "" : path.dirname(file);
    this.tooltip = file;
    this.command = {
      command: "vscode.open",
      title: "Open File",
      arguments: [this.resourceUri],
    };
    this.iconPath = vscode.ThemeIcon.File;
  }
}

function resolveUri(file: string): vscode.Uri {
  const root = vscode.workspace.workspaceFolders?.[0];
  if (root && !path.isAbsolute(file)) {
    return vscode.Uri.joinPath(root.uri, file);
  }
  return vscode.Uri.file(file);
}

export class GroupTreeProvider
  implements vscode.TreeDataProvider<GroupTreeItem>
{
  private _onDidChangeTreeData = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  constructor(private readonly store: GroupStore) {
    store.onDidChange(() => this._onDidChangeTreeData.fire());
  }

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: GroupTreeItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: GroupTreeItem): GroupTreeItem[] {
    if (!element) {
      return this.store.list().map((g) => new GroupNode(g));
    }
    if (element.kind === "group") {
      return element.group.files.map((f) => new FileNode(element.group.id, f));
    }
    return [];
  }
}
