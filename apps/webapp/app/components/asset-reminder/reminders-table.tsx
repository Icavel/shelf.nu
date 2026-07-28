import { useState } from "react";
import type { Prisma } from "@prisma/client";
import { useParams } from "react-router";
import colors from "tailwindcss/colors";
import type { ASSET_REMINDER_INCLUDE_FIELDS } from "~/modules/asset-reminder/fields";
import { List } from "../list";
import ReminderTeamMembers from "./reminder-team-members";
import SetOrEditReminderDialog from "./set-or-edit-reminder-dialog";
import { ListContentWrapper } from "../list/content-wrapper";
import { Filters } from "../list/filters";
import { SortBy } from "../list/filters/sort-by";
import { Badge } from "../shared/badge";
import { Button } from "../shared/button";
import { DateS } from "../shared/date";
import { Td, Th } from "../table";
import ActionsDropdown from "./actions-dropdown";
import When from "../when/when";

type RemindersTableProps = {
  isAssetReminderPage?: boolean;
};

export const REMINDERS_SORTING_OPTIONS = {
  name: "Nome",
  alertDateTime: "Horário do Alerta",
  createdAt: "Data de Criação",
  updatedAt: "Data de Atualização",
} as const;

export default function RemindersTable({
  isAssetReminderPage,
}: RemindersTableProps) {
  const [isReminderDialogOpen, setIsReminderDialogOpen] = useState(false);
  const { assetId } = useParams<{ assetId: string }>();

  const emptyStateTitle = isAssetReminderPage
    ? "Nenhum lembrete para este ativo"
    : "Nenhum lembrete criado ainda.";

  return (
    <ListContentWrapper className="mb-4">
      <Filters
        slots={{
          "right-of-search": (
            <SortBy
              sortingOptions={REMINDERS_SORTING_OPTIONS}
              defaultSortingBy="alertDateTime"
            />
          ),
        }}
      />

      <List
        className="overflow-x-hidden"
        ItemComponent={ListContent}
        customEmptyStateContent={{
          title: emptyStateTitle,
          text: (
            <p>
              O que você está esperando? Crie seu primeiro{" "}
              {isAssetReminderPage ? (
                <Button
                  type="button"
                  variant="link"
                  onClick={() => {
                    setIsReminderDialogOpen(true);
                  }}
                >
                  lembrete
                </Button>
              ) : (
                "lembrete"
              )}{" "}
              agora!
            </p>
          ),
        }}
        headerChildren={
          <>
            <Th>Mensagem</Th>
            <When truthy={!isAssetReminderPage}>
              <Td>Ativo</Td>
            </When>
            <Th>Data do Alerta</Th>
            <Th>Status</Th>
            <Th>Usuários</Th>
          </>
        }
        extraItemComponentProps={{ isAssetReminderPage }}
      />

      <SetOrEditReminderDialog
        action={isAssetReminderPage ? `/assets/${assetId}` : undefined}
        open={isReminderDialogOpen}
        onClose={() => {
          setIsReminderDialogOpen(false);
        }}
      />
    </ListContentWrapper>
  );
}

function ListContent({
  item,
  extraProps,
}: {
  item: Prisma.AssetReminderGetPayload<{
    include: typeof ASSET_REMINDER_INCLUDE_FIELDS;
  }>;
  extraProps: { isAssetReminderPage: boolean };
}) {
  const now = new Date();
  const status =
    now < new Date(item.alertDateTime) ? "Pendente" : "Lembrete enviado";

  return (
    <>
      <Td className="md:min-w-60">{item.name}</Td>
      <Td className="max-w-62 md:max-w-96">{item.message}</Td>
      <When truthy={!extraProps.isAssetReminderPage}>
        <Td>
          <Button
            className="hover:underline"
            to={`/assets/${item.asset.id}/overview`}
            target="_blank"
            variant={"link-gray"}
          >
            {item.asset.title}
          </Button>
        </Td>
      </When>
      <Td>
        <DateS date={item.alertDateTime} includeTime />
      </Td>
      <Td>
        <Badge
          color={
            status === "Pendente" ? colors.yellow["500"] : colors.green["500"]
          }
        >
          {status}
        </Badge>
      </Td>
      <Td>
        <ReminderTeamMembers
          teamMembers={item.teamMembers}
          isAlreadySent={status === "Lembrete enviado"}
        />
      </Td>
      <Td>
        <ActionsDropdown reminder={item} />
      </Td>
    </>
  );
}
