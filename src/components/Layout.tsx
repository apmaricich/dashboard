import React from "react";
import { Box } from "ink";
import { WidgetConfig } from "../config/loader.js";
import { LayoutResult } from "../lib/layout.js";
import { getWidgetByType } from "../lib/widget-registry.js";
import { Theme } from "../themes/index.js";
import FoundationWidget from "./FoundationWidget.js";

export interface LayoutProps {
  /** Widget configurations to render */
  widgets: WidgetConfig[];
  /** Computed layout positions and dimensions for each widget */
  layout: LayoutResult[];
  /** Active dashboard theme */
  theme: Theme;
  /** Terminal column count */
  columns: number;
  /** Terminal row count */
  rows: number;
}

/**
 * Reusable layout component that renders all dashboard widgets
 * at their computed positions using absolute positioning.
 */
const Layout = ({ widgets, layout, theme, columns, rows }: LayoutProps) => {
  return (
    <Box width={columns} height={rows - 1}>
      {widgets.map((widget, index) => {
        const entry = getWidgetByType(widget.type);
        const WidgetComponent = entry?.component;
        if (!WidgetComponent) {
          console.error(`Unknown widget type: ${widget.type}`);
          return null; // Skip unknown widget types
        }
        const layoutInfo = layout[index] || {
          x: 0,
          y: 0,
          width: columns,
          height: rows - 1,
        };
        return (
          <FoundationWidget
            key={widget.name}
            config={widget}
            layout={layoutInfo}
            theme={theme}
            position="absolute"
            left={layoutInfo.x}
            top={layoutInfo.y}
          >
            <WidgetComponent config={widget} />
          </FoundationWidget>
        );
      })}
    </Box>
  );
};

export default Layout;
