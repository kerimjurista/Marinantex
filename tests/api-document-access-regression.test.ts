import { describe, expect, it, vi } from "vitest";
import type { DocumentStatus, UserRole } from "@prisma/client";
import { DocumentAccessGuard } from "@/apps/api/src/security/guards/document-access.guard";
import { DocumentsService } from "@/apps/api/src/documents/documents.service";

type PermissionInput = {
  permission: "view" | "comment" | "edit" | "finalize" | "status";
  role: UserRole;
  isOwner: boolean;
  status: DocumentStatus;
};

function evaluatePermission(input: PermissionInput): boolean {
  const guard = Object.create(DocumentAccessGuard.prototype) as {
    evaluatePermission: (payload: PermissionInput) => boolean;
  };
  return guard.evaluatePermission(input);
}

describe("document access policy regression", () => {
  it("denies non-owner document view for non-admin roles", () => {
    const allowed = evaluatePermission({
      permission: "view",
      role: "EDITOR",
      isOwner: false,
      status: "DRAFT",
    });

    expect(allowed).toBe(false);
  });

  it("allows document owner view", () => {
    const allowed = evaluatePermission({
      permission: "view",
      role: "REVIEWER",
      isOwner: true,
      status: "DRAFT",
    });

    expect(allowed).toBe(true);
  });

  it("denies non-owner view even for admin role", () => {
    const allowed = evaluatePermission({
      permission: "view",
      role: "ADMIN",
      isOwner: false,
      status: "DRAFT",
    });

    expect(allowed).toBe(false);
  });

  it("denies non-owner edits and immutable document edits", () => {
    const deniedForNonOwner = evaluatePermission({
      permission: "edit",
      role: "EDITOR",
      isOwner: false,
      status: "DRAFT",
    });
    const deniedForFinal = evaluatePermission({
      permission: "edit",
      role: "EDITOR",
      isOwner: true,
      status: "FINAL",
    });

    expect(deniedForNonOwner).toBe(false);
    expect(deniedForFinal).toBe(false);
  });
});

describe("documents list ownership filtering", () => {
  it("restricts list query to owner for non-admin users", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const service = new DocumentsService(
      { document: { findMany } } as any,
      {} as any,
      {} as any,
    );

    await service.list("tenant-1", {}, { actorUserId: "user-1", actorRole: "EDITOR" });

    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: "tenant-1",
          ownerId: "user-1",
        }),
      }),
    );
  });

  it("forces owner filter for admin as well", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const service = new DocumentsService(
      { document: { findMany } } as any,
      {} as any,
      {} as any,
    );

    await service.list("tenant-1", {}, { actorUserId: "admin-1", actorRole: "ADMIN" });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: "tenant-1",
          ownerId: "admin-1",
        }),
      }),
    );
  });
});
