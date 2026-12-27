import { Stack } from "expo-router";
import { FlatList } from "react-native";
import { PersonRow } from "@/components/person-row";
import { Button, Empty, Loading, LoadError } from "@/components/ui";
import { messageOf } from "@/lib/api";
import { useBlock, useBlockedPeople } from "@/lib/people";

export default function BlockedPeople() {
  const list = useBlockedPeople();
  return (
    <>
      <Stack.Screen options={{ title: "Blocked people" }} />
      <FlatList
        data={list.data ?? []}
        keyExtractor={(person) => person.id}
        renderItem={({ item }) => <PersonRow person={item} right={<Unblock id={item.id} username={item.username} />} />}
        ListEmptyComponent={list.isPending ? <Loading />
          : list.isError ? <LoadError message={messageOf(list.error, "Couldn't load this list.")} onRetry={() => void list.refetch()} />
          : <Empty>You haven&apos;t blocked anyone.</Empty>}
      />
    </>
  );
}

function Unblock({ id, username }: { id: string; username: string }) {
  const block = useBlock();
  return (
    <Button small variant="secondary" label="Unblock" accessibilityLabel={`Unblock @${username}`} busy={block.isPending}
      onPress={() => block.mutate({ id, block: false })} />
  );
}
