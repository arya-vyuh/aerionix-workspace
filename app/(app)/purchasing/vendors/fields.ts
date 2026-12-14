import type { FieldDef } from "@/components/client";
export const VENDOR_FIELDS: (FieldDef | FieldDef[])[] = [
  [{ name: "name", label: "Vendor name", required: true }, { name: "gstin", label: "GSTIN" }],
  [{ name: "city", label: "City" }, { name: "state", label: "State" }],
  [{ name: "contact_name", label: "Contact person" }, { name: "email", label: "Email", type: "email" }, { name: "phone", label: "Phone" }],
  [{ name: "capabilities", label: "Capabilities", type: "tags", help: "For example: CNC milling, anodising, extrusion" }, { name: "monthly_capacity", label: "Monthly capacity (units)", type: "number" }],
  [{ name: "payment_terms", label: "Payment terms", placeholder: "For example: 30 days from invoice" }, { name: "status", label: "Status", type: "select", options: [{ value: "active", label: "Active" }, { value: "on_hold", label: "On hold" }, { value: "blocked", label: "Blocked" }] }],
  { name: "notes", label: "Notes", type: "textarea", full: true },
];
export const PART_FIELDS: (FieldDef | FieldDef[])[] = [
  [{ name: "sku", label: "SKU", required: true }, { name: "name", label: "Name", required: true }],
  [{ name: "category", label: "Category" }, { name: "material", label: "Material" }, { name: "uom", label: "Unit", placeholder: "pcs" }],
  [{ name: "reorder_level", label: "Reorder level", type: "number", help: "A low-stock alert is raised at or below this quantity." }],
  { name: "description", label: "Description", type: "textarea", full: true },
];
