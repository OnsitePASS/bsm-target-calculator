# Blind Spot Target Calculator: user guide

A single offline file that turns an OE "angle + distance" target spec into two tape measurements: **X straight back (or forward)** from point A along the centerline, and **Y straight out** from that spot (E). Works on Mac and in Windows/Parallels in Chrome, Edge or Safari. No internet needed, except for VIN decoding.

The tool starts blank and has no vehicle data built in. Look up the angle and Distance to Target in the OE procedure for each vehicle and enter them.

## Open it
1. Unzip `Blind-Spot-Target-Calculator.zip` anywhere (Desktop or Documents).
2. Double-click `Blind Spot Target Calculator.html`. It opens in your browser.
3. If Windows asks which app to use, pick Chrome or Edge.

## Use it
1. Optional: type the **VIN** and click **Decode VIN**. It checks the VIN (17 characters, no I/O/Q, check digit) and asks NHTSA for the Year, Make, Model, trim, body and drive, the same way the SMS does. With no internet, it fills in the model year and maker from the VIN itself, and you type the rest. The Year Make Model then shows beside the **Vehicle & setup** heading in the same format as the SMS job list (for example `2024 Honda Accord`), with a **Save vehicle** link. A check-digit warning shows in small text under the VIN. Clearing or changing the VIN clears the YMM. The **×** inside the VIN box (tooltip *Clear vehicle*) clears all vehicle info: the VIN, YMM, warning, the saved-vehicle choice, and sets Rear again. Angle and distance stay unless they were loaded from the saved vehicle, in which case the tool returns to its blank start.
2. Choose **Rear** or **Front**. Front puts point A at the front bumper center and the targets in front of the car. The math is the same.
3. Pick units: mm, inches, ft/in or m. Inches accept fractions like `6 5/16`.
4. Enter **Angle from SI** and **Distance to Target** from the OE procedure in the highlighted block of the left pane, or drag the **sliders** under them. The drawing moves the targets as you drag.
5. Any two values work (at least one must be a length). Blue boxes are what you entered; the green **Calculated Values** block shows the rest. Typing in a third box replaces the oldest entry, and using a slider makes Angle and Distance the two entered values.
   - **Different left / right:** if the procedure gives each side its own angle or distance, tick **Different left / right** at the right end of the "From the OE procedure" header. You get LEFT and RIGHT entry cards (the right one starts as a copy) and Left / Right calculated values; each side solves on its own, and the drawing shows each side's own triangle, target and foot point (E<sub>L</sub>, E<sub>R</sub>). Untick it to go back to one mirrored set (it uses the left side, after asking if the two differ). Saved vehicles, export/import and the print sheet keep both sides.
6. Read **X** (Centerline leg) and **Y** (Side leg) in the left pane or on the labels in the drawing, then:
   1. Mark A at the center of the rear (or front) bumper.
   2. Snap the centerline through A and B, extended past the car.
   3. Measure X straight back (or forward) from A and mark E.
   4. Square off at E (3-4-5 check numbers are on the print sheet) and measure Y out to D.
   5. Check: the tape from A to D should read the Distance to Target.
   6. Set the target over D at the height the OE procedure gives, facing the sensor.
   7. Repeat on the other side if the procedure uses both sides.
7. Click **Print layout sheet** for a one-page sheet with the drawing, the key numbers, a 3-4-5 square check and RO/tech/date lines.

## Saved vehicles
1. After decoding a VIN, click **Save vehicle** beside the Year Make Model, or click **Add vehicle**. The form is filled in with the VIN, the decoded Year/Make/Model/trim/body/drive, the current angle and distance, and Rear/Front.
2. Optional extras: reflector height, procedure name, how to find point A, the inspection area and the vehicle size for the drawing.
3. Saved vehicles stay **in this browser on this computer**. They don't go to the SMS yet. Each one remembers Rear or Front.
4. **Export JSON** downloads every saved vehicle. **Import JSON** loads them on another computer, and older export files still import.
5. The record uses the SMS field names (`vin`, `vehicle_year`, `vehicle_make`, `vehicle_model`) so it can move into the SMS later.

## Notes
- The drawing is to scale on a 1 m grid. The car is a generic sedan picture stretched to the vehicle's length and width (4900 x 1850 mm if you don't enter a size).
- Always follow the current OE procedure, including its tolerance and its keep-clear area. This tool only converts the angle and distance.
- Future options: laying out from the bumper corner, connecting to the SMS, and a Tech Academy "Math with Trig" animation built from the slider view.

For building and editing the tool, see the main `README.md`.
