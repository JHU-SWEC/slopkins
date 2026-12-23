import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from "react-native";
import { useReduceMotion } from "@/lib/reduce-motion";

const COLORS = ["#002d72", "#68ace5", "#10b981", "#f59e0b", "#f43f5e", "#a855f7"];
const PIECES = 60;

const makePieces = () => Array.from({ length: PIECES }, (_, i) => {
  const angle = Math.random() * Math.PI * 2;
  const speed = 120 + Math.random() * 260;
  return {
    color: COLORS[i % COLORS.length],
    size: 6 + Math.random() * 6,
    x: Math.cos(angle) * speed,
    y: Math.sin(angle) * speed - 160,
    turns: `${Math.round((Math.random() - 0.5) * 1440)}deg`,
  };
});

/** One burst over the screen. Nothing when Reduce Motion is on. */
export function Confetti() {
  const still = useReduceMotion();
  const { height } = useWindowDimensions();
  const [pieces] = useState(makePieces);
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (still) return;
    const fall = Animated.timing(progress, { toValue: 1, duration: 2400, easing: Easing.out(Easing.quad), useNativeDriver: true });
    fall.start();
    return () => fall.stop();
  }, [progress, still]);

  if (still) return null;
  return (
    <View pointerEvents="none" accessibilityElementsHidden style={[StyleSheet.absoluteFill, styles.layer]}>
      {pieces.map((piece, i) => (
        <Animated.View
          key={i}
          style={{
            position: "absolute", left: "50%", top: "30%", borderRadius: 1,
            width: piece.size, height: piece.size * 0.45, backgroundColor: piece.color,
            opacity: progress.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateX: progress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, piece.x, piece.x * 1.3] }) },
              { translateY: progress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, piece.y, piece.y + height * 0.7] }) },
              { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ["0deg", piece.turns] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ layer: { overflow: "hidden", zIndex: 10 } });
