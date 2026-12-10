import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useApp } from '@/context/AppContext';

export interface BarDatum {
  label: string;
  value: number;
  secondary?: number;
}

export function MiniBarChart({
  data,
  height = 148,
  color,
  secondaryColor,
  unit = '',
}: {
  data: BarDatum[];
  height?: number;
  color?: string;
  secondaryColor?: string;
  unit?: string;
}) {
  const { colors } = useApp();
  const primary = color ?? colors.primary;
  const secondary = secondaryColor ?? colors.danger;

  if (!data.length) {
    return (
      <View style={[styles.empty, { height }]}>
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>暂无图表数据</Text>
      </View>
    );
  }

  const width = 320;
  const padTop = 16;
  const padBottom = 24;
  const chartH = height - padTop - padBottom;
  const maxVal = Math.max(1, ...data.map((d) => Math.max(d.value, d.secondary ?? 0)));
  const slotW = width / data.length;
  const barW = Math.max(4, Math.min(20, slotW * (secondaryColor ? 0.36 : 0.58)));
  const labelStep = Math.max(1, Math.ceil(data.length / 6));

  return (
    <View style={styles.wrap}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        {[0, 0.5, 1].map((frac, idx) => {
          const y = padTop + chartH * (1 - frac);
          return (
            <Line
              key={idx}
              x1={0}
              y1={y}
              x2={width}
              y2={y}
              stroke={colors.border}
              strokeDasharray="3,3"
              strokeWidth={1}
            />
          );
        })}
        <SvgText x={2} y={11} fontSize={9} fill={colors.textMuted}>
          {`${Math.round(maxVal)}${unit}`}
        </SvgText>
        {data.map((d, i) => {
          const cx = i * slotW + slotW / 2;
          const h1 = Math.max(d.value > 0 ? 2 : 0, (d.value / maxVal) * chartH);
          const y1 = padTop + chartH - h1;
          const hasSec = secondaryColor !== undefined && d.secondary !== undefined;
          const h2 = hasSec ? Math.max((d.secondary ?? 0) > 0 ? 2 : 0, ((d.secondary ?? 0) / maxVal) * chartH) : 0;
          const y2 = padTop + chartH - h2;
          return (
            <React.Fragment key={`${d.label}-${i}`}>
              <Rect
                x={hasSec ? cx - barW - 1 : cx - barW / 2}
                y={y1}
                width={barW}
                height={h1}
                rx={3}
                fill={primary}
              />
              {hasSec && (
                <Rect
                  x={cx + 1}
                  y={y2}
                  width={barW}
                  height={h2}
                  rx={3}
                  fill={secondary}
                />
              )}
              {i % labelStep === 0 && (
                <SvgText
                  x={cx}
                  y={height - 6}
                  fontSize={9}
                  fill={colors.textMuted}
                  textAnchor="middle"
                >
                  {d.label}
                </SvgText>
              )}
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
}

export function Sparkline({
  values,
  height = 44,
  color,
}: {
  values: number[];
  height?: number;
  color?: string;
}) {
  const { colors } = useApp();
  const stroke = color ?? colors.success;
  if (values.length < 2) return null;

  const width = 200;
  const pad = 4;
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const range = Math.max(1, max - min);
  const stepX = width / (values.length - 1);

  const pts = values.map((v, i) => {
    const x = i * stepX;
    const y = pad + (1 - (v - min) / range) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const linePath = `M ${pts.join(' L ')}`;
  const areaPath = `${linePath} L ${width},${height} L 0,${height} Z`;

  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
      <Path d={areaPath} fill={stroke} fillOpacity={0.14} />
      <Path d={linePath} fill="none" stroke={stroke} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
