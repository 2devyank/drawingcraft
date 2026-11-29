export type AiNodeType =
  | 'rect'
  | 'roundRect'
  | 'ellipse'
  | 'diamond'
  | 'cylinder'
  | 'cloud'
  | 'sticky';

export interface AiNode {
  id: string;
  type: AiNodeType;
  label: string;
  fill?: string;
  stroke?: string;
}

export interface AiEdge {
  from: string;
  to: string;
  label?: string;
}

export interface AiDiagramGraph {
  title: string;
  layoutDirection: 'TB' | 'LR'; // Top-to-Bottom or Left-to-Right
  nodes: AiNode[];
  edges: AiEdge[];
}
