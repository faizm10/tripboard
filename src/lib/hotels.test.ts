import { describe, expect, it } from "vitest";
import { agendaHotelEvents, groupStaysByCity, hotelOnDay, selectStay, selectedStayTotalCents, stayNights } from "@/lib/hotels";
import type { CityStop, HotelStay } from "@/lib/types";

const seoul: CityStop = { id: "seoul", name: "Seoul", country: "South Korea", sortOrder: 1 };
const busan: CityStop = { id: "busan", name: "Busan", country: "South Korea", sortOrder: 2 };

function stay(partial: Partial<HotelStay> & Pick<HotelStay, "id" | "name" | "startDate" | "endDate">): HotelStay {
  return {
    address: "",
    coordinates: [0, 0],
    status: "planned",
    priceCents: 0,
    currency: "CAD",
    ...partial,
  };
}

const korea: HotelStay[] = [
  stay({ id: "just4u", name: "Just4U", cityId: "seoul", startDate: "2027-05-01", endDate: "2027-05-06", priceCents: 45_000, status: "planned" }),
  stay({ id: "hamory", name: "Hamory Guesthouse", cityId: "seoul", startDate: "2027-05-01", endDate: "2027-05-06", priceCents: 37_700, status: "shortlisted" }),
  stay({ id: "gray", name: "Hotel Gray", cityId: "busan", startDate: "2027-05-06", endDate: "2027-05-09", priceCents: 21_000, status: "planned" }),
];

describe("hotel stays", () => {
  it("counts nights from check-in to check-out", () => {
    expect(stayNights("2027-05-01", "2027-05-06")).toBe(5);
    expect(stayNights("2027-05-06", "2027-05-09")).toBe(3);
  });

  it("groups stays by city and check-in date", () => {
    const groups = groupStaysByCity(korea, [seoul, busan], "South Korea");
    expect(groups.map((group) => group.city)).toEqual(["Seoul", "Busan"]);
    expect(groups[0].stays.map((item) => item.name)).toEqual(["Hamory Guesthouse", "Just4U"]);
  });

  it("totals selected stays and leaves backups and credits out", () => {
    expect(selectedStayTotalCents(korea)).toBe(66_000);
    expect(selectedStayTotalCents(korea.map((item) => ({ ...item, creditCents: 5_000 })))).toBe(66_000);
  });

  it("swaps a Seoul backup in without booking it", () => {
    const next = selectStay(korea, "hamory");
    expect(next.find((item) => item.id === "hamory")?.status).toBe("planned");
    expect(next.find((item) => item.id === "just4u")?.status).toBe("shortlisted");
    expect(next.find((item) => item.id === "gray")?.status).toBe("planned");
    expect(selectedStayTotalCents(next)).toBe(58_700);
    expect(next.every((item) => item.status !== "booked")).toBe(true);
  });

  it("builds one check-in and check-out per selected stay", () => {
    const events = agendaHotelEvents(korea, [seoul, busan], "South Korea");
    expect(events.map((event) => event.id)).toEqual([
      "just4u:check-in",
      "just4u:check-out",
      "gray:check-in",
      "gray:check-out",
    ]);
    expect(agendaHotelEvents(selectStay(korea, "hamory"), [seoul, busan]).map((event) => event.hotelId)).toEqual([
      "hamory",
      "hamory",
      "gray",
      "gray",
    ]);
  });

  it("starts a travel day at the stay that checks in", () => {
    expect(hotelOnDay(korea, "2027-05-06")?.name).toBe("Hotel Gray");
    expect(hotelOnDay(korea, "2027-05-03")?.name).toBe("Just4U");
  });
});
