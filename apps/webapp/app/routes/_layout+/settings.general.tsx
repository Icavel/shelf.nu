import { Currency, OrganizationRoles, OrganizationType } from "@prisma/client";
import {
  MaxFileSizeExceededError,
  parseFormData,
} from "@remix-run/form-data-parser";
import type {
  ActionFunctionArgs,
  LoaderFunctionArgs,
  MetaFunction,
} from "react-router";
import { data, redirect, useLoaderData } from "react-router";

import { z } from "zod";
import { ExportBackupButton } from "~/components/assets/export-backup-button";
import { ErrorContent } from "~/components/errors";

import type { HeaderData } from "~/components/layout/header/types";
import TransferOwnershipCard, {
  TransferOwnershipSchema,
} from "~/components/settings/transfer-ownership-card";

import { Card } from "~/components/shared/card";
import {
  EditGeneralWorkspaceSettingsFormSchema,
  EditWorkspacePermissionsSettingsFormSchema,
  EditWorkspaceSSOSettingsFormSchema,
  WorkspaceEditForms,
} from "~/components/workspace/edit-form";
import { db } from "~/database/db.server";
import {
  getOrganizationAdmins,
  transferOwnership,
  updateOrganization,
  updateOrganizationPermissions,
} from "~/modules/organization/service.server";
import { getOrganizationTierLimit } from "~/modules/tier/service.server";
import { appendToMetaTitle } from "~/utils/append-to-meta-title";
import { resolveShowShelfBranding } from "~/utils/branding";
import { DEFAULT_MAX_IMAGE_UPLOAD_SIZE } from "~/utils/constants";
import { sendNotification } from "~/utils/emitter/send-notification.server";
import { ShelfError, makeShelfError } from "~/utils/error";
import { payload, error, parseData } from "~/utils/http.server";
import {
  PermissionAction,
  PermissionEntity,
} from "~/utils/permissions/permission.data";
import { requirePermission } from "~/utils/roles.server";
import {
  getOwnerSubscriptionInfo,
  premiumIsEnabled,
} from "~/utils/stripe.server";
import {
  canExportAssets,
  canHideShelfBranding,
} from "~/utils/subscription.server";
import { tw } from "~/utils/tw";
import { resolveUserDisplayName } from "~/utils/user";

export async function loader({ context, request }: LoaderFunctionArgs) {
  const authSession = context.getSession();
  const { userId } = authSession;

  try {
    const { organizationId, organizations, currentOrganization } =
      await requirePermission({
        userId: authSession.userId,
        request,
        entity: PermissionEntity.generalSettings,
        action: PermissionAction.read,
      });

    const [user, tierLimit, admins, ownerSubscriptionInfo] = await Promise.all([
      db.user
        .findUniqueOrThrow({
          where: {
            id: userId,
          },
          select: {
            firstName: true,
            displayName: true,
            tierId: true,
            userOrganizations: {
              include: {
                organization: {
                  include: {
                    ssoDetails: true,
                    _count: {
                      select: {
                        assets: true,
                        members: true,
                        locations: true,
                      },
                    },
                    owner: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        displayName: true,
                        profilePicture: true,
                      },
                    },
                  },
                },
              },
            },
          },
        })
        .catch((cause) => {
          throw new ShelfError({
            cause,
            message: "Usuário não encontrado",
            additionalData: { userId, organizationId },
            label: "Settings",
          });
        }),
      /* Check the tier limit */
      getOrganizationTierLimit({
        organizationId,
        organizations,
      }),
      getOrganizationAdmins({ organizationId }),
      // Get subscription info for the workspace owner (for transfer dialog)
      getOwnerSubscriptionInfo(currentOrganization.userId, organizationId),
    ]);

    const header: HeaderData = {
      title: "Geral",
    };

    const canHideBranding = canHideShelfBranding(tierLimit);

    // Team tier users can only hide branding on team workspaces
    // Plus tier users can only hide branding on personal workspaces
    const canHideBrandingForThisWorkspace =
      canHideBranding &&
      (currentOrganization.type === OrganizationType.TEAM ||
        user.tierId === "tier_1");

    // Count owner's other team workspaces (for warning about tier downgrade)
    const ownerOtherTeamWorkspacesCount = await db.organization.count({
      where: {
        userId: currentOrganization.userId,
        type: OrganizationType.TEAM,
        id: { not: currentOrganization.id },
      },
    });

    return payload({
      header,
      organization: currentOrganization,
      canExportAssets: canExportAssets(tierLimit),
      canHideShelfBranding: canHideBrandingForThisWorkspace,
      user,
      curriences: Object.keys(Currency),
      isPersonalWorkspace:
        currentOrganization.type === OrganizationType.PERSONAL,
      admins,
      ownerSubscriptionInfo,
      ownerOtherTeamWorkspacesCount,
      premiumIsEnabled,
    });
  } catch (cause) {
    const reason = makeShelfError(cause, { userId });
    throw data(error(reason), { status: reason.status });
  }
}

export const handle = {
  breadcrumb: () => "Geral",
};

export const meta: MetaFunction<typeof loader> = ({ data }) => [
  { title: data ? appendToMetaTitle(data.header.title) : "" },
];

export const ErrorBoundary = () => <ErrorContent />;

export async function action({ context, request }: ActionFunctionArgs) {
  const authSession = context.getSession();
  const { userId } = authSession;

  try {
    const { organizationId, currentOrganization, role, organizations } =
      await requirePermission({
        userId: authSession.userId,
        request,
        entity: PermissionEntity.generalSettings,
        action: PermissionAction.update,
      });

    const [tierLimit, user] = await Promise.all([
      getOrganizationTierLimit({
        organizationId,
        organizations,
      }),
      db.user.findUniqueOrThrow({
        where: { id: userId },
        select: { tierId: true },
      }),
    ]);

    const canHideBranding = canHideShelfBranding(tierLimit);

    // Team tier users can only hide branding on team workspaces
    // Plus tier users can only hide branding on personal workspaces
    const canHideBrandingForThisWorkspace =
      canHideBranding &&
      (currentOrganization.type === OrganizationType.TEAM ||
        user.tierId === "tier_1");

    const clonedRequest = request.clone();
    const formData = await clonedRequest.formData();

    const { intent } = parseData(
      formData,
      z.object({
        intent: z.enum(["general", "permissions", "sso", "transfer-ownership"]),
      }),
      {
        additionalData: {
          organizationId,
        },
      }
    );

    switch (intent) {
      case "general": {
        const schema = EditGeneralWorkspaceSettingsFormSchema(
          currentOrganization.type === "PERSONAL"
        );

        const payload = parseData(formData, schema, {
          additionalData: { userId, organizationId },
        });

        const { name, currency, id, qrIdDisplayPreference, showShelfBranding } =
          payload;

        /** User is allowed to edit his/her current organization only not other organizations. */
        if (currentOrganization.id !== id) {
          throw new ShelfError({
            cause: null,
            message: "Você não tem permissão para editar esta organização.",
            label: "Organization",
            shouldBeCaptured: false,
          });
        }

        let nextShowShelfBranding = resolveShowShelfBranding(
          showShelfBranding,
          currentOrganization.showShelfBranding
        );

        if (!canHideBrandingForThisWorkspace) {
          nextShowShelfBranding = true;
        }

        let formDataFile: FormData;
        try {
          formDataFile = await parseFormData(request, {
            maxFileSize: DEFAULT_MAX_IMAGE_UPLOAD_SIZE,
          });
        } catch (parseError) {
          if (parseError instanceof MaxFileSizeExceededError) {
            const reason = new ShelfError({
              cause: parseError,
              message: `Image size exceeds maximum allowed size of ${
                DEFAULT_MAX_IMAGE_UPLOAD_SIZE / (1024 * 1024)
              }MB`,
              status: 400,
              label: "Organization",
              additionalData: { organizationId, field: "image" },
              shouldBeCaptured: false,
            });
            return data(error(reason), { status: reason.status });
          }

          const reason = makeShelfError(parseError, { userId, organizationId });
          return data(error(reason), { status: reason.status });
        }

        const file = formDataFile.get("image") as File | null;

        await updateOrganization({
          id,
          name,
          image: file || null,
          userId: authSession.userId,
          currency,
          qrIdDisplayPreference,
          showShelfBranding: nextShowShelfBranding,
        });

        sendNotification({
          title: "Espaço de trabalho atualizado",
          message: "Seu espaço de trabalho foi atualizado com sucesso",
          icon: { name: "success", variant: "success" },
          senderId: authSession.userId,
        });

        return redirect("/settings/general");
      }
      case "permissions": {
        const schema = EditWorkspacePermissionsSettingsFormSchema();

        const payload = parseData(formData, schema, {
          additionalData: { userId, organizationId },
        });

        const {
          id,
          selfServiceCanSeeCustody,
          selfServiceCanSeeBookings,
          baseUserCanSeeCustody,
          baseUserCanSeeBookings,
        } = payload;

        /** User is allowed to edit his/her current organization only not other organizations. */
        if (currentOrganization.id !== id) {
          throw new ShelfError({
            cause: null,
            message: "Você não tem permissão para editar esta organização.",
            label: "Organization",
            shouldBeCaptured: false,
          });
        }

        await updateOrganizationPermissions({
          id,
          configuration: {
            selfServiceCanSeeCustody,
            selfServiceCanSeeBookings,
            baseUserCanSeeCustody,
            baseUserCanSeeBookings,
          },
        });

        sendNotification({
          title: "Espaço de trabalho atualizado",
          message: "Seu espaço de trabalho foi atualizado com sucesso",
          icon: { name: "success", variant: "success" },
          senderId: authSession.userId,
        });

        return redirect("/settings/general");
      }
      case "sso": {
        if (role !== OrganizationRoles.OWNER) {
          throw new ShelfError({
            cause: null,
            title: "Permissão negada",
            message: "Você não tem permissão para editar configurações de SSO.",
            label: "Settings",
          });
        }

        if (!currentOrganization.enabledSso) {
          throw new ShelfError({
            cause: null,
            message: "SSO não está habilitado para esta organização.",
            label: "Settings",
          });
        }
        const schema = EditWorkspaceSSOSettingsFormSchema(
          currentOrganization.enabledSso
        );

        const payload = parseData(formData, schema, {
          additionalData: { userId, organizationId },
        });

        const { id, selfServiceGroupId, adminGroupId, baseUserGroupId } =
          payload;

        /** User is allowed to edit his/her current organization only not other organizations. */
        if (currentOrganization.id !== id) {
          throw new ShelfError({
            cause: null,
            message: "Você não tem permissão para editar esta organização.",
            label: "Organization",
            shouldBeCaptured: false,
          });
        }

        await updateOrganization({
          id,
          userId: authSession.userId,
          ssoDetails: {
            selfServiceGroupId: selfServiceGroupId as string,
            adminGroupId: adminGroupId as string,
            baseUserGroupId: baseUserGroupId as string,
          },
        });

        sendNotification({
          title: "Workspace updated",
          message: "Your workspace has been updated successfully",
          icon: { name: "success", variant: "success" },
          senderId: authSession.userId,
        });

        return redirect("/settings/general");
      }
      case "transfer-ownership": {
        const parsedData = parseData(formData, TransferOwnershipSchema, {
          additionalData: { userId, organizationId },
        });

        const { newOwner } = await transferOwnership({
          currentOrganization,
          newOwnerId: parsedData.newOwner,
          userId: authSession.userId,
          transferSubscription: parsedData.transferSubscription,
        });

        sendNotification({
          title: "Propriedade transferida",
          message: `Você transferiu com sucesso a propriedade de ${
            currentOrganization.name
          } para ${resolveUserDisplayName(newOwner)}`,
          icon: { name: "success", variant: "success" },
          senderId: authSession.userId,
        });

        return redirect("/assets");
      }
      default: {
        throw new ShelfError({
          cause: null,
          message: "Ação inválida",
          additionalData: { intent },
          label: "Team",
        });
      }
    }
  } catch (cause) {
    const reason = makeShelfError(cause, { userId });
    // File size errors are now handled in the validation above
    return data(error(reason), { status: reason.status });
  }
}

export default function GeneralPage() {
  const {
    organization,
    canExportAssets,
    admins,
    ownerSubscriptionInfo,
    ownerOtherTeamWorkspacesCount,
    premiumIsEnabled: premiumEnabled,
  } = useLoaderData<typeof loader>();
  return (
    <div className="mb-2.5 flex flex-col justify-between">
      <WorkspaceEditForms
        name={organization.name}
        currency={organization.currency}
        qrIdDisplayPreference={organization.qrIdDisplayPreference}
      />

      <Card className={tw("mb-0")}>
        <h4 className="text-text-lg font-semibold">Backup de ativos</h4>
        <p className=" text-sm text-gray-600">
          Baixe um backup dos seus ativos. Se você quiser restaurar um backup,
          entre em contato com o suporte.
        </p>
        <p className=" font-italic mb-2 text-sm text-gray-600">
          NOTA IMPORTANTE: Códigos QR não serão incluídos na exportação. Devido
          à natureza de como os códigos QR da Shelf funcionam, eles atualmente
          não podem ser exportados com os ativos porque têm IDs únicos. <br />
          Importar um backup criará apenas um novo código QR para cada ativo.
        </p>
        <ExportBackupButton canExportAssets={canExportAssets} />
      </Card>

      <TransferOwnershipCard
        admins={admins}
        ownerSubscriptionInfo={ownerSubscriptionInfo}
        ownerOtherTeamWorkspacesCount={ownerOtherTeamWorkspacesCount}
        premiumIsEnabled={premiumEnabled}
      />
    </div>
  );
}
