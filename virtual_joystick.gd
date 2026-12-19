## virtual_joystick.gd
## Floating single-thumb joystick. Put this on a full-screen Control (anchors = Full Rect,
## mouse_filter = Ignore) that lives inside a CanvasLayer. Touch anywhere on the LEFT half
## of the screen to spawn the stick under your thumb.
class_name VirtualJoystick
extends Control

@export var radius := 90.0
@export var left_zone_ratio := 0.5          ## portion of screen width that spawns the stick
@export var dead_zone := 0.12

var output := Vector2.ZERO                   ## normalized -1..1, read by the player
var _touch_index := -1
var _origin := Vector2.ZERO
var _thumb := Vector2.ZERO


func _input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		var t := event as InputEventScreenTouch
		if t.pressed and _touch_index == -1 \
				and t.position.x < get_viewport_rect().size.x * left_zone_ratio:
			_touch_index = t.index
			_origin = t.position
			_thumb = t.position
			output = Vector2.ZERO
			queue_redraw()
		elif not t.pressed and t.index == _touch_index:
			_touch_index = -1
			output = Vector2.ZERO
			queue_redraw()
	elif event is InputEventScreenDrag:
		var d := event as InputEventScreenDrag
		if d.index == _touch_index:
			var offset := (d.position - _origin).limit_length(radius)
			_thumb = _origin + offset
			output = offset / radius
			if output.length() < dead_zone:
				output = Vector2.ZERO
			queue_redraw()


func _draw() -> void:
	if _touch_index == -1:
		return
	# Control sits at (0,0) with no transform, so screen coords == local coords.
	draw_arc(_origin, radius, 0.0, TAU, 48, Color(0.0, 0.9, 1.0, 0.35), 3.0, true)
	draw_circle(_thumb, radius * 0.38, Color(0.0, 0.9, 1.0, 0.55))
