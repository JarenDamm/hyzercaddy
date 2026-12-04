import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import QRCode from 'qrcode';

type Props = {
  value: string;
  size?: number;
};

type Bar = { x: number; w: number };

// Pure React Native QR matrix renderer using run-length merged horizontal bars
// so it renders crisply across Android, iOS, Web, and Jest with zero native SVG dependency.
export function QrCodeView({ value, size = 240 }: Props) {
  const matrix = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'L' });
    const count = qr.modules.size;
    const rows: Bar[][] = [];
    for (let y = 0; y < count; y++) {
      const bars: Bar[] = [];
      let x = 0;
      while (x < count) {
        if (qr.modules.get(y, x)) {
          const start = x;
          while (x < count && qr.modules.get(y, x)) x++;
          bars.push({ x: start, w: x - start });
        } else {
          x++;
        }
      }
      rows.push(bars);
    }
    return { count, rows };
  }, [value]);

  const quietModules = 2;
  const totalModules = matrix.count + quietModules * 2;
  const moduleSize = size / totalModules;
  const innerSize = matrix.count * moduleSize;

  return (
    <View
      accessible
      accessibilityLabel="Course QR code"
      style={[
        styles.frame,
        {
          width: size,
          height: size,
          padding: quietModules * moduleSize,
        },
      ]}
    >
      <View style={{ width: innerSize, height: innerSize }}>
        {matrix.rows.map((bars, y) =>
          bars.map((bar) => (
            <View
              key={`${y}-${bar.x}`}
              style={{
                position: 'absolute',
                left: bar.x * moduleSize,
                top: y * moduleSize,
                width: bar.w * moduleSize + 0.35,
                height: moduleSize + 0.35,
                backgroundColor: '#111113',
              }}
            />
          )),
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
});
