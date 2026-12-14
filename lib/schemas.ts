import { z } from "zod";
import { zDate, zOptId, zOptText } from "./api";

export const VendorSchema = z.object({
  name: z.string().min(2).max(160), gstin: zOptText, city: zOptText, state: zOptText, contact_name: zOptText, email: z.string().email().nullable().optional().or(z.literal("").transform(() => null)),
  phone: zOptText, capabilities: z.array(z.string().max(80)).max(40).optional(), monthly_capacity: z.coerce.number().int().min(0).nullable().optional(),
  payment_terms: zOptText, notes: zOptText, status: z.enum(["active", "on_hold", "blocked"]).optional(),
});
export const VENDOR_COLS = ["name", "gstin", "city", "state", "contact_name", "email", "phone", "capabilities", "monthly_capacity", "payment_terms", "notes", "status"];
export const PartSchema = z.object({
  sku: z.string().min(1).max(60), name: z.string().min(2).max(160), description: zOptText, category: zOptText, material: zOptText,
  uom: z.string().max(20).optional(), reorder_level: z.coerce.number().min(0).optional(),
});
export const PART_COLS = ["sku", "name", "description", "category", "material", "uom", "reorder_level"];

export const EmployeeSchema = z.object({
  name: z.string().min(2).max(120), work_email: z.string().email().nullable().optional().or(z.literal("").transform(() => null)), phone: zOptText, title: zOptText,
  department_id: zOptId, manager_id: zOptId, employment_status: z.enum(["onboarding", "active", "on_leave", "notice", "exited"]).optional(),
  employment_type: z.enum(["full_time", "part_time", "contract", "intern"]).optional(), start_date: zDate.nullable().optional(), location: zOptText,
  skills: z.array(z.string()).optional(), shift_id: zOptId,
  date_of_birth: zDate.nullable().optional(), pan: zOptText, bank_account: zOptText, ifsc: zOptText, annual_ctc: z.coerce.number().min(0).nullable().optional(), end_date: zDate.nullable().optional(),
});
