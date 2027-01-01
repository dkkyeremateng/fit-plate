package httpapi

import (
	"strings"
	"testing"
	"time"
)

// inKitchen turns on only the kitchen reminder.
func (p person) inKitchen(address string) {
	p.t.Helper()
	p.want(204, "PUT", "/v1/me/reminders/device", obj{"endpoint": address, "workouts": false, "kitchen": true})
}

// notices is what the phone would show now.
func (p person) notices() []any {
	p.t.Helper()
	return p.want(200, "GET", "/v1/me/reminders/now", nil).list("notices")
}

func (p person) saysNow(why string, want ...string) {
	p.t.Helper()
	got := []any{}
	for _, n := range p.notices() {
		got = append(got, n.(obj)["body"])
	}
	list := []any{}
	for _, w := range want {
		list = append(list, w)
	}
	same(p.t, why, got, list)
}

const workoutWords = "Your next workout is ready when you are."

func TestKitchenReminder(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T09:00:00Z") // a Monday
	ama := a.add("Ama", "Africa/Accra")
	got := ama.want(200, "GET", "/v1/me/reminders", nil)
	same(t, "in the evening", got.str("kitchen_time"), "19:30")
	same(t, "off", got.get("kitchen_here"), false)
	ama.plansOnly(14, "kontomire_agushi") // nothing to soak or thaw
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-04/lunch", obj{"meal_id": "red_red"})

	// An older app only sends the address, and gets what it always got.
	ama.reminded(phoneAddress)
	got = ama.want(200, "GET", "/v1/me/reminders", nil)
	same(t, "workouts only", []any{got.get("this_device"), got.get("kitchen_here")}, []any{true, false})
	a.at("2026-03-03T19:30:00Z")
	a.sends(0, "the kitchen reminder is off")

	a.at("2026-03-04T09:00:00Z")
	ama.inKitchen(phoneAddress)
	ama.reminded(phoneAddress) // the app opens again
	got = ama.want(200, "GET", "/v1/me/reminders", nil)
	same(t, "kitchen only", []any{got.get("this_device"), got.get("kitchen_here")}, []any{false, true})
	a.at("2026-03-04T18:00:00Z")
	a.sends(0, "a workout day")
	a.at("2026-03-04T19:30:00Z")
	a.sends(0, "nothing to do for Thursday")

	ama.want(200, "PUT", "/v1/meals/plan/2026-03-06/lunch", obj{"meal_id": "red_red"})
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-06/dinner", obj{"meal_id": "waakye_bowl"})
	a.at("2026-03-05T19:29:00Z")
	a.sends(0, "a moment early")
	ama.saysNow("nothing was sent")
	a.later(time.Minute)
	a.sends(1, "beans tomorrow")
	a.later(time.Minute)
	a.sends(0, "once")
	ama.saysNow("the beans, named once", "Soak overnight: black-eyed peas.")
	a.later(time.Hour)
	ama.saysNow("asked again", "Soak overnight: black-eyed peas.")
	a.later(2 * time.Hour)
	ama.saysNow("long ago")
}

func TestKitchenReminderTimes(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T09:00:00Z")
	kofi := a.add("Kofi", "America/New_York")
	kofi.plansOnly(14, "red_red")
	kofi.inKitchen(phoneAddress)
	days := []int{2}
	got := kofi.want(200, "PUT", "/v1/me/reminders", obj{"days": days, "time": "18:00", "kitchen_time": "21:15"})
	same(t, "saved", got.str("kitchen_time"), "21:15")
	got = kofi.want(200, "PUT", "/v1/me/reminders", obj{"days": days, "time": "19:00"})
	same(t, "an older app leaves it alone", []any{got.str("time"), got.str("kitchen_time")}, []any{"19:00", "21:15"})
	a.at("2026-03-03T02:14:00Z") // still Monday there
	a.sends(0, "21:14 at home")
	a.later(time.Minute)
	a.sends(1, "21:15 at home, on a day that isn't for workouts")

	// Another time for one doesn't bring back the other.
	kofi.want(204, "PUT", "/v1/me/reminders/device", obj{"endpoint": phoneAddress, "workouts": true, "kitchen": true})
	a.at("2026-03-04T00:00:00Z") // Tuesday 19:00
	a.sends(1, "to train")
	kofi.want(200, "PUT", "/v1/me/reminders", obj{"days": days, "time": "19:00", "kitchen_time": "19:30"})
	a.later(30 * time.Minute)
	a.sends(1, "for the kitchen")
	kofi.want(200, "PUT", "/v1/me/reminders", obj{"days": days, "time": "19:00", "kitchen_time": "20:00"})
	a.later(30 * time.Minute)
	a.sends(0, "both were sent today")

	// Both at once is one message, with the words for both.
	kofi.want(200, "PUT", "/v1/me/reminders", obj{"days": []int{4}, "time": "19:00", "kitchen_time": "19:00"})
	a.at("2026-03-06T00:00:00Z") // Thursday
	a.sends(1, "both")
	kofi.saysNow("both", "Soak overnight: black-eyed peas.", workoutWords)

	kofi.want(204, "PUT", "/v1/me/reminders/device", obj{"endpoint": phoneAddress, "workouts": true, "kitchen": false})
	a.at("2026-03-07T00:00:00Z")
	a.sends(0, "turned off")

	// Turning it on after its time starts tomorrow.
	kofi.inKitchen(phoneAddress)
	a.sends(0, "19:00 is now, so from tomorrow")
	a.at("2026-03-08T00:00:00Z")
	a.sends(1, "Saturday")
}

func TestKitchenReminderForWhatIsFrozen(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T09:00:00Z")
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	for _, p := range []person{ama, kofi} {
		p.want(200, "PATCH", "/v1/market", obj{"has_freezer": true, "shop_for": "two"})
		p.plansOnly(14, "kontomire_agushi")
		for _, day := range []string{"2026-03-04", "2026-03-10"} {
			p.want(200, "PUT", "/v1/meals/plan/"+day+"/dinner", obj{"meal_id": "goat_light_soup"})
		}
		p.inKitchen(phoneAddress + p.id)
	}
	ama.tick("two", "goat", ama.market().row("two", "goat")["amount"].(float64), "2026-03-02")
	a.at("2026-03-03T19:30:00Z")
	a.sends(0, "bought two days before, so it is still in the fridge")
	a.at("2026-03-09T19:30:00Z")
	a.sends(1, "only who has goat in the freezer")
	ama.saysNow("the goat", "Move to the fridge from the freezer: Goat meat.")
	kofi.saysNow("nobody ticked it, so there may be none")

	// The words are of now, not of when it was sent.
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-10/dinner", obj{"meal_id": "kontomire_agushi"})
	ama.saysNow("another dinner since", "Nothing needs doing this evening.")
}

func TestKitchenReminderOnCookingDays(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T09:00:00Z")
	ama := a.add("Ama", "Africa/Accra")
	ama.want(200, "PATCH", "/v1/market", obj{"has_freezer": true})
	plan := ama.cooks(7, "2026-03-05")
	names := map[string]string{}
	for _, m := range ama.want(200, "GET", "/v1/food", nil).list("meals") {
		names[m.(obj)["id"].(string)] = m.(obj)["short_name"].(string)
	}
	ama.inKitchen(phoneAddress)
	a.at("2026-03-04T19:30:00Z")
	a.sends(1, "tomorrow is for cooking")
	body := ama.notices()[0].(obj)["body"].(string)
	for _, day := range []string{"2026-03-05", "2026-03-06", "2026-03-09"} {
		for _, time := range []string{"lunch", "dinner"} {
			if name := names[plan.planned(day, time)["meal_id"].(string)]; !strings.Contains(body[strings.Index(body, "You cook: "):], name) {
				t.Errorf("%s is cooked tomorrow: %s", name, body)
			}
		}
	}
	for _, day := range []string{"2026-03-05", "2026-03-06"} {
		a.at(day + "T19:30:00Z")
		// The plan is a different one each time. Koose for breakfast needs its beans soaked, which is fine here.
		if n := a.round(); n != 0 {
			if body := ama.notices()[0].(obj)["body"].(string); body != "Soak overnight: black-eyed peas." {
				t.Errorf("%s: lunch and dinner are in the fridge, but it says %s", day, body)
			}
		}
	}
	a.at("2026-03-07T19:30:00Z")
	a.sends(1, "from the freezer now")
	body = ama.notices()[0].(obj)["body"].(string)
	for _, time := range []string{"lunch", "dinner"} {
		if name := names[plan.planned("2026-03-08", time)["meal_id"].(string)]; !strings.HasPrefix(body, "Move to the fridge from the freezer: ") || !strings.Contains(body, name) {
			t.Errorf("%s is in the freezer: %s", name, body)
		}
	}
}

func TestTryingTheKitchenReminder(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T09:00:00Z")
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	same(t, "never on", len(ama.notices()), 0)
	ama.refused(409, "reminders_off", "POST", "/v1/me/reminders/test?kind=kitchen", nil)
	ama.plansOnly(3, "red_red")
	ama.inKitchen(phoneAddress)
	ama.want(204, "POST", "/v1/me/reminders/test?kind=kitchen", nil)
	ama.saysNow("tomorrow's beans", "Soak overnight: black-eyed peas.")
	a.later(time.Minute)
	ama.want(204, "POST", "/v1/me/reminders/test", nil)
	ama.saysNow("only the new one", workoutWords)
	kofi.saysNow("not Kofi's")

	ama.refused(422, "invalid", "POST", "/v1/me/reminders/test?kind=walks", nil, "kind")
	ama.refused(422, "invalid", "PUT", "/v1/me/reminders/device", obj{"endpoint": phoneAddress, "workouts": false, "kitchen": false}, "workouts")
	for _, bad := range []string{"", "9:00", "24:00"} {
		ama.refused(422, "invalid", "PUT", "/v1/me/reminders", obj{"days": []int{1}, "time": "18:00", "kitchen_time": bad}, "kitchen_time")
	}
	ama.want(204, "DELETE", "/v1/me/reminders/device", nil)
	ama.saysNow("turned off")
	a.at("2026-03-02T19:30:00Z")
	a.sends(0, "turned off")
}
