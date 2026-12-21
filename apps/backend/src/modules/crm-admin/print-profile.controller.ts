import { Controller, Inject } from "@nestjs/common";
import type { Output, Parsed } from "@mybook/contracts";
import type { StaffMember } from "../../core/auth/staff";
import { CurrentStaff, Permissions } from "../../core/auth/staff.decorators";
import { Input } from "../../core/http/decorators";
import { Endpoint } from "../../core/http/endpoint";
import { PRINT_PROFILE_STORE, type PrintProfileStore } from "./print-profile.store";

@Controller()
export class PrintProfileController {
  constructor(@Inject(PRINT_PROFILE_STORE) private readonly profiles: PrintProfileStore) {}

  @Endpoint("crmPrintProfiles")
  @Permissions("settings.manage")
  async list(): Promise<Output<"crmPrintProfiles">> {
    return { profiles: await Promise.all([this.profiles.current("a5"), this.profiles.current("square")]) };
  }

  @Endpoint("crmPrintProfileHistory")
  @Permissions("settings.manage")
  async history(@Input() {format}: Parsed<"crmPrintProfileHistory">): Promise<Output<"crmPrintProfileHistory">> {
    return { profiles: await this.profiles.history(format) };
  }

  @Endpoint("crmPrintProfileSave")
  @Permissions("settings.manage")
  async save(@CurrentStaff() staff: StaffMember, @Input() {format, body}: Parsed<"crmPrintProfileSave">): Promise<Output<"crmPrintProfileSave"> | Response> {
    const snapshot = await this.profiles.append(format, body, staff.user.id);
    return snapshot ?? Response.json({code: "print_profile_conflict", error: "Черновик уже изменён. Обновите данные и сравните правки."},
      {status: 409, headers: {"cache-control": "no-store"}});
  }
}
