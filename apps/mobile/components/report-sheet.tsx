import { MAX_REPORT_DETAILS, REPORT_REASONS, type ReportReason, type ReportTarget } from "@slopkins/core/safety/reasons";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { messageOf } from "@/lib/api";
import { tick } from "@/lib/haptics";
import { sendReport, useBlock } from "@/lib/people";
import { FONTS, useColors } from "@/lib/theme";
import { Icon } from "./icon";
import { Sheet } from "./sheet";
import { Button, Txt } from "./ui";

/** Report a post, comment or profile: pick a reason, add details, send. Then it offers to block them too. */
export function ReportSheet({ target, person, open, alreadyBlocked = false, onReported, onClose }: {
  target: ReportTarget;
  /** Whose it is. */
  person: { id: string; username: string };
  open: boolean;
  alreadyBlocked?: boolean;
  /** Hide it here. The server already hides it from you from now on. */
  onReported?: () => void;
  onClose: () => void;
}) {
  const colors = useColors();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const report = useMutation({
    mutationFn: (picked: ReportReason) => sendReport({ target, reason: picked, details: details.trim() || undefined }),
  });
  const block = useBlock();
  const blocked = alreadyBlocked || block.isSuccess;
  // Once only, and after the sheet is away: hiding the post takes this sheet with it.
  const told = useRef(false);
  const close = () => {
    onClose();
    if (!report.isSuccess || told.current) return;
    told.current = true;
    setTimeout(() => onReported?.(), 400);
  };

  if (report.isSuccess) {
    return (
      <Sheet title="Thanks for telling us" open={open} onClose={close}>
        <Txt color="gray700">
          The Slopkins team will look at it. You won&apos;t see this {target.kind} anymore. @{person.username} won&apos;t know you reported it.
        </Txt>
        {blocked
          ? <Txt color="gray700">You blocked @{person.username}.</Txt>
          : <Button label={`Block @${person.username}`} variant="danger" busy={block.isPending}
              onPress={() => block.mutate({ id: person.id, block: true })} />}
        <Button label="Done" variant="secondary" onPress={close} />
      </Sheet>
    );
  }
  return (
    <Sheet title={`Report ${target.kind}`} subtitle={`Reports go to the Slopkins team. @${person.username} won't know who reported them.`}
      open={open} onClose={close}>
      <View accessibilityRole="radiogroup">
        {REPORT_REASONS.map(({ value, label }) => (
          <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: reason === value }}
            onPress={() => { tick(); setReason(value); }} style={[styles.reason, { borderColor: colors.gray200 }]}>
            <Txt style={{ flex: 1 }}>{label}</Txt>
            {reason === value && <Icon name="check" size={20} color={colors.accent} strokeWidth={2.4} />}
          </Pressable>
        ))}
      </View>
      <TextInput value={details} onChangeText={setDetails} maxLength={MAX_REPORT_DETAILS} multiline
        placeholder="Anything else we should know? (optional)" placeholderTextColor={colors.gray500} accessibilityLabel="Details, optional"
        style={[styles.details, { borderColor: colors.gray300, color: colors.foreground }]} />
      {report.error && <Txt size="small" color="danger" accessibilityLiveRegion="polite">{messageOf(report.error)}</Txt>}
      <Button label="Send report" variant="danger" disabled={!reason} busy={report.isPending} onPress={() => reason && report.mutate(reason)} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  reason: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth },
  details: { borderWidth: 1, borderRadius: 14, minHeight: 88, padding: 14, fontFamily: FONTS.regular, fontSize: 16, textAlignVertical: "top" },
});
