export type AdaptiveCardTextSize = "small" | "default" | "medium" | "large";
export type AdaptiveCardTextWeight = "lighter" | "default" | "bolder";
export type AdaptiveCardColor =
  | "default"
  | "dark"
  | "light"
  | "accent"
  | "good"
  | "warning"
  | "attention";
export type AdaptiveCardSpacing =
  | "none"
  | "small"
  | "default"
  | "medium"
  | "large";
export type AdaptiveCardContainerStyle =
  | "default"
  | "emphasis"
  | "accent"
  | "good"
  | "warning"
  | "attention";
export type AdaptiveCardBadgeStyle =
  | "default"
  | "accent"
  | "good"
  | "warning"
  | "attention";
export type AdaptiveCardActionStyle = "default" | "positive" | "destructive";
export type AdaptiveCardIcon =
  | "bell"
  | "message"
  | "at-sign"
  | "user-check"
  | "check-circle"
  | "alert-triangle"
  | "info"
  | "file-text"
  | "sparkles"
  | "clock";

export interface AdaptiveCardTextBlock {
  type: "TextBlock";
  text: string;
  size?: AdaptiveCardTextSize;
  weight?: AdaptiveCardTextWeight;
  color?: AdaptiveCardColor;
  isSubtle?: boolean;
  wrap?: boolean;
  maxLines?: number;
  spacing?: AdaptiveCardSpacing;
  separator?: boolean;
}

export interface AdaptiveCardFact {
  title: string;
  value: string;
}

export interface AdaptiveCardFactSet {
  type: "FactSet";
  facts: AdaptiveCardFact[];
  spacing?: AdaptiveCardSpacing;
  separator?: boolean;
}

export interface AdaptiveCardBadge {
  type: "Badge";
  text: string;
  style?: AdaptiveCardBadgeStyle;
  appearance?: "filled" | "tint";
  spacing?: AdaptiveCardSpacing;
}

export interface AdaptiveCardImage {
  type: "Image";
  /** Core file UUID; loaded through /api/files/:id with caller session. */
  fileId?: string;
  /** Curated built-in icon name. External image URLs are not allowed. */
  icon?: AdaptiveCardIcon;
  altText?: string;
  size?: "small" | "medium" | "large";
  style?: "default" | "person";
  spacing?: AdaptiveCardSpacing;
}

export interface AdaptiveCardInputText {
  type: "Input.Text";
  id: string;
  label?: string;
  placeholder?: string;
  isMultiline?: boolean;
  maxLength?: number;
  isRequired?: boolean;
  value?: string;
  spacing?: AdaptiveCardSpacing;
}

export interface AdaptiveCardInputChoice {
  title: string;
  value: string;
}

export interface AdaptiveCardInputChoiceSet {
  type: "Input.ChoiceSet";
  id: string;
  label?: string;
  choices: AdaptiveCardInputChoice[];
  style?: "compact" | "expanded";
  isMultiSelect?: boolean;
  isRequired?: boolean;
  value?: string;
  spacing?: AdaptiveCardSpacing;
}

export interface AdaptiveCardInputToggle {
  type: "Input.Toggle";
  id: string;
  title: string;
  value?: string;
  valueOn?: string;
  valueOff?: string;
  spacing?: AdaptiveCardSpacing;
}

export interface AdaptiveCardColumn {
  type: "Column";
  width?: "auto" | "stretch" | number;
  verticalContentAlignment?: "top" | "center" | "bottom";
  items: AdaptiveCardElement[];
}

export interface AdaptiveCardColumnSet {
  type: "ColumnSet";
  columns: AdaptiveCardColumn[];
  spacing?: AdaptiveCardSpacing;
  separator?: boolean;
}

export interface AdaptiveCardContainer {
  type: "Container";
  style?: AdaptiveCardContainerStyle;
  spacing?: AdaptiveCardSpacing;
  separator?: boolean;
  items: AdaptiveCardElement[];
}

export type AdaptiveCardElement =
  | AdaptiveCardTextBlock
  | AdaptiveCardFactSet
  | AdaptiveCardBadge
  | AdaptiveCardImage
  | AdaptiveCardInputText
  | AdaptiveCardInputChoiceSet
  | AdaptiveCardInputToggle
  | AdaptiveCardColumnSet
  | AdaptiveCardContainer;

export interface AdaptiveCardExecuteAction {
  type: "Action.Execute";
  id: string;
  title: string;
  verb: string;
  style?: AdaptiveCardActionStyle;
  associatedInputs?: "auto" | "none";
  confirm?: string;
}

export interface AdaptiveCardNavigateAction {
  type: "Action.Navigate";
  title: string;
  target?: "record" | "panel";
  style?: AdaptiveCardActionStyle;
}

export type AdaptiveCardAction =
  | AdaptiveCardExecuteAction
  | AdaptiveCardNavigateAction;

export interface AdaptiveCard {
  type: "AdaptiveCard";
  version: "1.5";
  body: AdaptiveCardElement[];
  actions?: AdaptiveCardAction[];
}

export declare const adaptiveCardLimits: {
  readonly maxBytes: number;
  readonly maxDepth: number;
  readonly maxElements: number;
  readonly maxActions: number;
  readonly maxFacts: number;
  readonly maxColumns: number;
  readonly maxChoices: number;
};

export declare const allowedCardIcons: readonly AdaptiveCardIcon[];

export declare class AdaptiveCardValidationError extends Error {
  constructor(message: string);
}

export declare function validateAdaptiveCard(input: unknown): AdaptiveCard;
