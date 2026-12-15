import { getEditTransformSpace } from "./edit_transform";
import { getRotationObjects, getSelectedMovingElements, moveElementsInSpace, rotateOnAxis } from "../transform";

const UNIT_AXES = {
	x: new THREE.Vector3(1, 0, 0),
	y: new THREE.Vector3(0, 1, 0),
	z: new THREE.Vector3(0, 0, 1),
};

function getAxisColor(axis) {
	if (axis === 'x') return gizmo_colors.r;
	if (axis === 'y') return gizmo_colors.g;
	if (axis === 'z') return gizmo_colors.b;
	return gizmo_colors.outline;
}

function snapValue(val, step) {
	if (!step || step <= 0) return val;
	return Math.round(val / step) * step;
}

function screenToPlane(preview, clientX, clientY, plane) {
	let rect = preview.canvas.getBoundingClientRect();
	let ndc = new THREE.Vector2(
		((clientX - rect.left) / rect.width) * 2 - 1,
		-((clientY - rect.top) / rect.height) * 2 + 1
	);
	let raycaster = new THREE.Raycaster();
	raycaster.setFromCamera(ndc, preview.camera);
	let hit = new THREE.Vector3();
	if (raycaster.ray.intersectPlane(plane, hit)) {
		return hit;
	}
	return null;
}

function worldToScreen(preview, worldPos) {
	let rect = preview.canvas.getBoundingClientRect();
	let projected = worldPos.clone().project(preview.camera);
	return {
		x: rect.left + (projected.x * 0.5 + 0.5) * rect.width,
		y: rect.top + (-projected.y * 0.5 + 0.5) * rect.height,
	};
}

export const ModalTransform = {
	active: null,
	guide_lines: [],

	clearGuideLines() {
		for (let line of this.guide_lines) {
			scene.remove(line);
			line.geometry.dispose();
			line.material.dispose();
		}
		this.guide_lines.length = 0;
	},

	updateGuideLines() {
		this.clearGuideLines();
		let state = this.active;
		if (!state || !state.axis_lock) return;

		let axes_to_draw = state.axis_lock.length === 1
			? [state.axis_lock]
			: state.axis_lock.split('');

		let origin = state.pivot_local.clone();
		for (let axis of axes_to_draw) {
			let dir = this.getAxisWorldDirection(axis).normalize();
			let geom = new THREE.BufferGeometry().setFromPoints([
				origin.clone().addScaledVector(dir, -1000),
				origin.clone().addScaledVector(dir, 1000),
			]);
			let mat = new THREE.LineBasicMaterial({
				color: getAxisColor(axis),
				depthTest: false,
				transparent: true,
				opacity: 0.85,
			});
			let line = new THREE.Line(geom, mat);
			line.renderOrder = 999;
			line.frustumCulled = false;
			scene.add(line);
			this.guide_lines.push(line);
		}
	},

	getAxisWorldDirection(axis) {
		let state = this.active;
		let dir = UNIT_AXES[axis].clone();
		if (!state) return dir;

		if (state.is_animate) {
			let space = state.mode === 'rotate'
				? BarItems.rotation_space.value
				: BarItems.transform_space.value;
			if (space === 'local' && state.anim_mesh) {
				let q = new THREE.Quaternion();
				state.anim_mesh.getWorldQuaternion(q);
				dir.applyQuaternion(q);
			} else if (space === 'parent' && state.anim_mesh) {
				if (state.mode === 'rotate') {
					// Respect gimbal axis direction in parent rotation space
					let parentQuat = new THREE.Quaternion();
					if (state.anim_mesh.parent) {
						state.anim_mesh.parent.getWorldQuaternion(parentQuat);
					}
					let order = state.anim_mesh.rotation.order || 'ZYX';
					let current = parentQuat.clone();
					let stepQuat = new THREE.Quaternion();
					for (let i = 0; i < 3; i++) {
						let ax = order[i].toLowerCase();
						if (ax === axis) break;
						stepQuat.setFromAxisAngle(UNIT_AXES[ax], state.anim_mesh.rotation[ax] || 0);
						current.multiply(stepQuat);
					}
					dir.applyQuaternion(current);
				} else if (state.anim_mesh.parent) {
					let q = new THREE.Quaternion();
					state.anim_mesh.parent.getWorldQuaternion(q);
					dir.applyQuaternion(q);
				}
			}
		} else {
			let space = getEditTransformSpace();
			if (state.mode === 'rotate' && BarItems.rotation_space.value === 'parent' && state.rot_mesh) {
				let parentQuat = new THREE.Quaternion();
				if (state.rot_mesh.parent) {
					state.rot_mesh.parent.getWorldQuaternion(parentQuat);
				}
				let order = state.rot_mesh.rotation.order || 'ZYX';
				let current = parentQuat.clone();
				let stepQuat = new THREE.Quaternion();
				for (let i = 0; i < 3; i++) {
					let ax = order[i].toLowerCase();
					if (ax === axis) break;
					stepQuat.setFromAxisAngle(UNIT_AXES[ax], state.rot_mesh.rotation[ax] || 0);
					current.multiply(stepQuat);
				}
				dir.applyQuaternion(current);
			} else if (space === 2 && state.ref_mesh) {
				let q = new THREE.Quaternion();
				state.ref_mesh.getWorldQuaternion(q);
				dir.applyQuaternion(q);
			} else if (space instanceof OutlinerNode && space.mesh) {
				let q = new THREE.Quaternion();
				space.mesh.getWorldQuaternion(q);
				dir.applyQuaternion(q);
			}
		}
		return dir.normalize();
	},

	snapshotEditState(state) {
		let elements = getSelectedMovingElements();
		let groups = Group.all.filter(g => g.selected);
		state.edit_elements = elements;
		state.edit_groups = groups;
		state.element_snapshots = elements.map(el => {
			let snap = {
				el,
				from: el.from instanceof Array ? el.from.slice() : null,
				to: el.to instanceof Array ? el.to.slice() : null,
				origin: el.origin instanceof Array ? el.origin.slice() : null,
				position: el.position instanceof Array ? el.position.slice() : null,
				rotation: el.rotation instanceof Array ? el.rotation.slice() : null,
				vertices: null,
			};
			if (el instanceof Mesh) {
				snap.vertices = {};
				for (let key in el.vertices) {
					snap.vertices[key] = el.vertices[key].slice();
				}
			}
			return snap;
		});
		state.group_snapshots = groups.map(g => ({
			group: g,
			origin: g.origin.slice(),
			rotation: g.rotation.slice(),
		}));
	},

	restoreEditState(state) {
		for (let snap of state.element_snapshots) {
			let el = snap.el;
			if (snap.from && el.from) el.from.V3_set(snap.from);
			if (snap.to && el.to) el.to.V3_set(snap.to);
			if (snap.origin && el.origin) el.origin.V3_set(snap.origin);
			if (snap.position && el.position) el.position.V3_set(snap.position);
			if (snap.rotation && el.rotation) el.rotation.V3_set(snap.rotation);
			if (snap.vertices && el instanceof Mesh) {
				for (let key in snap.vertices) {
					el.vertices[key].V3_set(snap.vertices[key]);
				}
			}
		}
		for (let snap of state.group_snapshots) {
			snap.group.origin.V3_set(snap.origin);
			snap.group.rotation.V3_set(snap.rotation);
		}
		Canvas.updateView({
			elements: state.edit_elements,
			element_aspects: { geometry: true, transform: true },
			groups: state.edit_groups,
			group_aspects: { transform: true },
		});
	},

	restoreAnimateState(state) {
		if (!state.anim_kf) return;
		let dp = state.anim_kf.data_points[0];
		dp.x = state.anim_initial_dp.x;
		dp.y = state.anim_initial_dp.y;
		dp.z = state.anim_initial_dp.z;
		Animator.preview();
	},

	start(mode) {
		if (this.active) {
			let prev_mode = this.active.mode;
			this.cancel();
			if (prev_mode === mode) return;
		}
		if (Dialog.open || open_menu || Transformer.dragging) return;

		let preview = Preview.selected || Preview.all[0];
		if (!preview) return;

		let is_animate = Modes.animate;
		let state = {
			mode,
			is_animate,
			preview,
			axis_lock: null,
			start_mouse: { x: mouse_pos.x, y: mouse_pos.y },
			last_mouse: { x: mouse_pos.x, y: mouse_pos.y },
			accumulated_angle: 0,
			last_angle: 0,
			applied_delta: new THREE.Vector3(),
			applied_angle: 0,
			has_changed: false,
			pivot_world: new THREE.Vector3(),
			pivot_local: new THREE.Vector3(),
			pivot_screen: { x: 0, y: 0 },
		};

		if (is_animate) {
			if (!Animation.selected) return;
			let animator = Animation.selected.getBoneAnimator();
			let channel = mode === 'grab' ? 'position' : (mode === 'rotate' ? 'rotation' : 'scale');
			if (!animator || !animator.channels[channel]) return;

			if (Timeline.playing) Timeline.pause();

			let target_node = Group.first_selected || Outliner.selected[0];
			if (!target_node || !target_node.mesh) return;

			let { before, result, new_keyframe } = animator.getOrMakeKeyframe(channel);
			Undo.initEdit({ keyframes: before ? [before] : [] });
			result.select();

			state.anim_channel = channel;
			state.anim_kf = result;
			state.anim_created = before ? null : [result, ...(new_keyframe ? [new_keyframe] : [])];
			state.anim_initial_dp = {
				x: result.data_points[0].x,
				y: result.data_points[0].y,
				z: result.data_points[0].z,
			};
			state.anim_initial_calc = [result.calc('x'), result.calc('y'), result.calc('z')];
			state.anim_mesh = target_node.mesh;
			state.anim_parent_quat = new THREE.Quaternion();
			if (target_node.mesh.parent) {
				target_node.mesh.parent.getWorldQuaternion(state.anim_parent_quat);
			}

			if (target_node.getWorldCenter) {
				state.pivot_local.copy(target_node.getWorldCenter(true));
			} else {
				target_node.scene_object.getWorldPosition(state.pivot_local);
				state.pivot_local.sub(scene.position);
			}
			state.pivot_world.copy(state.pivot_local).add(scene.position);
		} else {
			if (!Modes.edit && !Modes.pose) return;
			if (!Outliner.selected.length && !Group.first_selected) return;

			this.snapshotEditState(state);
			let rot_objs = getRotationObjects();
			let rot_obj = rot_objs instanceof Array ? rot_objs[0] : rot_objs;
			state.rot_mesh = rot_obj?.mesh || null;
			state.ref_mesh = (Group.first_selected && Format.bone_rig)
				? Group.first_selected.mesh
				: (Outliner.selected[0]?.mesh || null);

			let rotate_group = mode === 'rotate' && Group.first_selected && Format.bone_rig && !Outliner.selected.length;
			if (rotate_group) {
				Undo.initEdit({ groups: Group.multi_selected });
			} else {
				Undo.initEdit({ elements: state.edit_elements, groups: state.edit_groups });
			}

			if (mode === 'rotate' && rot_obj) {
				if (rot_obj.mesh) {
					rot_obj.mesh.getWorldPosition(state.pivot_world);
					state.pivot_local.copy(state.pivot_world).sub(scene.position);
				} else {
					state.pivot_local.copy(rot_obj.getWorldCenter()).sub(scene.position);
					state.pivot_world.copy(state.pivot_local).add(scene.position);
				}
			} else {
				let center = getSelectionCenter();
				state.pivot_local.fromArray(center);
				state.pivot_world.copy(state.pivot_local).add(scene.position);
			}
		}

		// Camera plane through pivot_world
		let cam_dir = new THREE.Vector3();
		preview.camera.getWorldDirection(cam_dir);
		state.cam_dir = cam_dir;
		state.cam_right = new THREE.Vector3(1, 0, 0).applyQuaternion(preview.camera.quaternion).normalize();
		state.cam_up = new THREE.Vector3(0, 1, 0).applyQuaternion(preview.camera.quaternion).normalize();
		state.trackball = false;
		state.cam_plane = new THREE.Plane().setFromNormalAndCoplanarPoint(cam_dir.clone().negate(), state.pivot_world);
		state.start_hit = screenToPlane(preview, state.start_mouse.x, state.start_mouse.y, state.cam_plane) || state.pivot_world.clone();
		state.pivot_screen = worldToScreen(preview, state.pivot_world);
		state.last_angle = Math.atan2(state.start_mouse.y - state.pivot_screen.y, state.start_mouse.x - state.pivot_screen.x);
		state.start_dist = Math.max(Math.hypot(state.start_mouse.x - state.pivot_screen.x, state.start_mouse.y - state.pivot_screen.y), 12);

		this.active = state;
		this.updateStatus(0);

		window.addEventListener('mousemove', this._onMouseMove, true);
		window.addEventListener('pointerdown', this._onPointerDown, true);
		window.addEventListener('mousedown', this._onPointerDown, true);
		window.addEventListener('keydown', this._onKeyDown, true);
		window.addEventListener('contextmenu', this._onContextMenu, true);
	},

	updateStatus(text) {
		let state = this.active;
		if (!state) return;
		let label = state.mode === 'grab'
			? 'Grab'
			: (state.mode === 'rotate' ? (state.trackball ? 'Trackball' : 'Rotate') : 'Scale');
		let axis_str = state.axis_lock ? ` ${state.axis_lock.toUpperCase()}` : '';
		let full = text ? `${label}${axis_str}: ${text}` : `${label}${axis_str}`;
		Blockbench.setCursorTooltip(full);
		Blockbench.setStatusBarText(full);
	},

	applyFromEvent(e) {
		let state = this.active;
		if (!state) return;

		let shift = e.shiftKey || Pressing.overrides.shift;
		let ctrl = e.ctrlKey || e.metaKey || Pressing.overrides.ctrl;

		if (state.mode === 'grab') {
			let hit = screenToPlane(state.preview, e.clientX, e.clientY, state.cam_plane);
			if (!hit) return;
			let world_delta = hit.clone().sub(state.start_hit);
			let snap = canvasGridSize(shift, ctrl);
			let final_world_delta = new THREE.Vector3();
			let tooltip = '';

			if (state.axis_lock && state.axis_lock.length === 1) {
				let dir = this.getAxisWorldDirection(state.axis_lock);
				let dist = snapValue(world_delta.dot(dir), snap);
				final_world_delta.copy(dir).multiplyScalar(dist);
				tooltip = trimFloatNumber(dist, 3);
			} else if (state.axis_lock && state.axis_lock.length === 2) {
				let axes = state.axis_lock.split('');
				let parts = [];
				for (let ax of axes) {
					let dir = this.getAxisWorldDirection(ax);
					let dist = snapValue(world_delta.dot(dir), snap);
					final_world_delta.addScaledVector(dir, dist);
					parts.push(trimFloatNumber(dist, 3));
				}
				tooltip = parts.join(', ');
			} else {
				final_world_delta.set(
					snapValue(world_delta.x, snap),
					snapValue(world_delta.y, snap),
					snapValue(world_delta.z, snap)
				);
				tooltip = `${trimFloatNumber(final_world_delta.x, 3)}, ${trimFloatNumber(final_world_delta.y, 3)}, ${trimFloatNumber(final_world_delta.z, 3)}`;
			}

			state.has_changed = true;

			if (state.is_animate) {
				let local_delta = final_world_delta.clone().applyQuaternion(state.anim_parent_quat.clone().invert());
				this.restoreAnimateState(state);
				state.anim_kf.offset('x', local_delta.x);
				state.anim_kf.offset('y', local_delta.y);
				state.anim_kf.offset('z', local_delta.z);
				Animator.preview();
			} else {
				this.restoreEditState(state);
				if (final_world_delta.x) moveElementsInSpace(final_world_delta.x, 0, 0);
				if (final_world_delta.y) moveElementsInSpace(final_world_delta.y, 1, 0);
				if (final_world_delta.z) moveElementsInSpace(final_world_delta.z, 2, 0);
				updateSelection();
			}
			this.updateStatus(tooltip);

		} else if (state.mode === 'rotate') {
			let snap = getRotationInterval(e);

			if (state.trackball) {
				let angle_up = snapValue((e.clientX - state.start_mouse.x) * 0.5, snap);
				let angle_right = snapValue((e.clientY - state.start_mouse.y) * 0.5, snap);
				state.has_changed = true;

				if (state.is_animate) {
					this.restoreAnimateState(state);
					let kf = state.anim_kf;
					let mesh = state.anim_mesh;
					let rotWorldMatrix = new THREE.Matrix4()
						.makeRotationAxis(state.cam_up, Math.degToRad(angle_up))
						.multiply(new THREE.Matrix4().makeRotationAxis(state.cam_right, Math.degToRad(angle_right)));
					rotWorldMatrix.multiply(mesh.matrixWorld);
					if (Timeline.selected_animator?.rotation_global !== true && mesh.parent) {
						let inverse = new THREE.Matrix4().copy(mesh.parent.matrixWorld).invert();
						rotWorldMatrix.premultiply(inverse);
					}
					mesh.matrix.copy(rotWorldMatrix);
					mesh.setRotationFromMatrix(rotWorldMatrix);
					let old_rotation = mesh.pre_rotation ?? mesh.fix_rotation;
					let rotation = mesh.rotation;
					if (kf.animator.quaternion_interpolation) {
						let q = Reusable.quat1.setFromEuler(old_rotation);
						mesh.quaternion.premultiply(q.invert());
					} else {
						rotation.x -= old_rotation.x;
						rotation.y -= old_rotation.y;
						rotation.z -= old_rotation.z;
					}
					kf.offset('x', Math.roundTo(Math.trimDeg(Math.radToDeg(rotation.x) - kf.calc('x')), 4));
					kf.offset('y', Math.roundTo(Math.trimDeg(Math.radToDeg(rotation.y) - kf.calc('y')), 4));
					kf.offset('z', Math.roundTo(Math.trimDeg(Math.radToDeg(rotation.z) - kf.calc('z')), 4));
					Animator.preview();
				} else {
					this.restoreEditState(state);
					if (angle_up !== 0) {
						rotateOnAxis(n => n + angle_up, state.cam_up);
					}
					if (angle_right !== 0) {
						rotateOnAxis(n => n + angle_right, state.cam_right);
					}
					Canvas.updatePositions(true);
					Transformer.updateSelection();
				}
				this.updateStatus(`${trimFloatNumber(angle_up, 2)}°, ${trimFloatNumber(angle_right, 2)}°`);
				return;
			}

			let cur_angle = Math.atan2(e.clientY - state.pivot_screen.y, e.clientX - state.pivot_screen.x);
			let delta_rad = cur_angle - state.last_angle;
			if (delta_rad > Math.PI) delta_rad -= Math.PI * 2;
			if (delta_rad < -Math.PI) delta_rad += Math.PI * 2;
			state.last_angle = cur_angle;
			state.accumulated_angle += Math.radToDeg(delta_rad);

			let sign = -1;
			if (state.axis_lock && state.axis_lock.length === 1) {
				let dir = this.getAxisWorldDirection(state.axis_lock);
				sign = dir.dot(state.cam_dir) > 0 ? 1 : -1;
			}
			let target_deg = snapValue(state.accumulated_angle * sign, snap);
			state.has_changed = true;

			if (state.is_animate) {
				this.restoreAnimateState(state);
				let kf = state.anim_kf;
				if (state.axis_lock && state.axis_lock.length === 1 && BarItems.rotation_space.value === 'parent') {
					kf.offset(state.axis_lock, target_deg);
				} else {
					let mesh = state.anim_mesh;
					let normal = (state.axis_lock && state.axis_lock.length === 1)
						? this.getAxisWorldDirection(state.axis_lock)
						: state.cam_dir.clone().negate();
					let rotWorldMatrix = new THREE.Matrix4().makeRotationAxis(normal, Math.degToRad(target_deg));
					rotWorldMatrix.multiply(mesh.matrixWorld);
					if (Timeline.selected_animator?.rotation_global !== true && mesh.parent) {
						let inverse = new THREE.Matrix4().copy(mesh.parent.matrixWorld).invert();
						rotWorldMatrix.premultiply(inverse);
					}
					mesh.matrix.copy(rotWorldMatrix);
					mesh.setRotationFromMatrix(rotWorldMatrix);
					let old_rotation = mesh.pre_rotation ?? mesh.fix_rotation;
					let rotation = mesh.rotation;
					if (kf.animator.quaternion_interpolation) {
						let q = Reusable.quat1.setFromEuler(old_rotation);
						mesh.quaternion.premultiply(q.invert());
					} else {
						rotation.x -= old_rotation.x;
						rotation.y -= old_rotation.y;
						rotation.z -= old_rotation.z;
					}
					kf.offset('x', Math.roundTo(Math.trimDeg(Math.radToDeg(rotation.x) - kf.calc('x')), 4));
					kf.offset('y', Math.roundTo(Math.trimDeg(Math.radToDeg(rotation.y) - kf.calc('y')), 4));
					kf.offset('z', Math.roundTo(Math.trimDeg(Math.radToDeg(rotation.z) - kf.calc('z')), 4));
				}
				Animator.preview();
			} else {
				this.restoreEditState(state);
				if (target_deg !== 0) {
					if (state.axis_lock && state.axis_lock.length === 1) {
						let axis_num = getAxisNumber(state.axis_lock);
						rotateOnAxis(n => n + target_deg, axis_num);
					} else {
						let view_normal = state.cam_dir.clone().negate();
						rotateOnAxis(n => n + target_deg, view_normal);
					}
				}
				Canvas.updatePositions(true);
				Transformer.updateSelection();
			}
			this.updateStatus(`${trimFloatNumber(target_deg, 2)}°`);

		} else if (state.mode === 'scale') {
			let cur_dist = Math.hypot(e.clientX - state.pivot_screen.x, e.clientY - state.pivot_screen.y);
			let raw_factor = cur_dist / state.start_dist;
			let grid_snap = canvasGridSize(shift, ctrl);
			let factor_snap = grid_snap * 0.1;
			let factor = Math.max(0.01, snapValue(raw_factor, factor_snap));
			let axes_mask = [true, true, true];
			if (state.axis_lock) {
				axes_mask = [
					state.axis_lock.includes('x'),
					state.axis_lock.includes('y'),
					state.axis_lock.includes('z'),
				];
			}

			state.has_changed = true;

			if (state.is_animate) {
				this.restoreAnimateState(state);
				let kf = state.anim_kf;
				['x', 'y', 'z'].forEach((ax, i) => {
					if (!axes_mask[i]) return;
					let base = state.anim_initial_calc[i];
					let next = Math.roundTo(base * factor, 4);
					kf.offset(ax, next - base);
				});
				Animator.preview();
			} else {
				this.restoreEditState(state);
				let pivot = state.pivot_local.toArray();

				for (let snap of state.element_snapshots) {
					let el = snap.el;
					if (el instanceof Cube) {
						for (let i = 0; i < 3; i++) {
							if (!axes_mask[i]) continue;
							el.from[i] = snapValue((snap.from[i] - pivot[i]) * factor + pivot[i], grid_snap);
							el.to[i] = snapValue((snap.to[i] - pivot[i]) * factor + pivot[i], grid_snap);
							if (snap.origin) {
								el.origin[i] = snapValue((snap.origin[i] - pivot[i]) * factor + pivot[i], grid_snap);
							}
						}
					} else if (el instanceof Mesh && snap.vertices) {
						let selected_verts = Project.mesh_selection[el.uuid]?.vertices;
						let verts = (selected_verts && selected_verts.length) ? selected_verts : Object.keys(el.vertices);
						let local_pivot = el.mesh.worldToLocal(state.pivot_world.clone()).toArray();
						for (let vkey of verts) {
							let orig = snap.vertices[vkey];
							for (let i = 0; i < 3; i++) {
								if (!axes_mask[i]) continue;
								el.vertices[vkey][i] = snapValue((orig[i] - local_pivot[i]) * factor + local_pivot[i], grid_snap);
							}
						}
					} else if (snap.origin && el.origin) {
						for (let i = 0; i < 3; i++) {
							if (!axes_mask[i]) continue;
							el.origin[i] = snapValue((snap.origin[i] - pivot[i]) * factor + pivot[i], grid_snap);
						}
					}
				}
				for (let snap of state.group_snapshots) {
					for (let i = 0; i < 3; i++) {
						if (!axes_mask[i]) continue;
						snap.group.origin[i] = snapValue((snap.origin[i] - pivot[i]) * factor + pivot[i], grid_snap);
					}
				}
				Canvas.updateView({
					elements: state.edit_elements,
					element_aspects: { geometry: true, transform: true },
					groups: state.edit_groups,
					group_aspects: { transform: true },
					selection: true,
				});
			}
			this.updateStatus(trimFloatNumber(factor, 3));
		}
	},

	confirm() {
		let state = this.active;
		if (!state) return;
		this.cleanup();

		if (state.has_changed) {
			if (state.is_animate) {
				Undo.finishEdit(`Modal ${state.mode}`, state.anim_created ? { keyframes: state.anim_created } : undefined);
				Animator.preview();
			} else {
				Undo.finishEdit(`Modal ${state.mode}`);
				updateSelection();
			}
		} else {
			Undo.cancelEdit(!!state.anim_created);
		}
	},

	cancel() {
		let state = this.active;
		if (!state) return;
		this.cleanup();

		if (state.is_animate) {
			this.restoreAnimateState(state);
			Undo.cancelEdit(!!state.anim_created);
			Animator.preview();
		} else {
			this.restoreEditState(state);
			Undo.cancelEdit(true);
			updateSelection();
		}
	},

	cleanup() {
		window.removeEventListener('mousemove', this._onMouseMove, true);
		window.removeEventListener('pointerdown', this._onPointerDown, true);
		window.removeEventListener('mousedown', this._onPointerDown, true);
		window.removeEventListener('keydown', this._onKeyDown, true);
		window.removeEventListener('contextmenu', this._onContextMenu, true);
		this.clearGuideLines();
		this.active = null;
		Blockbench.setCursorTooltip();
		Blockbench.setStatusBarText();
	},

	_swallowTrailingClick() {
		const swallow = (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			ev.stopImmediatePropagation();
		};
		const events = ['mousedown', 'pointerup', 'mouseup', 'click', 'contextmenu'];
		for (let type of events) {
			window.addEventListener(type, swallow, true);
		}
		const release = () => {
			setTimeout(() => {
				for (let type of events) {
					window.removeEventListener(type, swallow, true);
				}
			}, 30);
			window.removeEventListener('mouseup', release, true);
			window.removeEventListener('pointerup', release, true);
		};
		window.addEventListener('mouseup', release, true);
		window.addEventListener('pointerup', release, true);
		setTimeout(release, 600);
	},

	_onMouseMove(e) {
		if (!ModalTransform.active) return;
		ModalTransform.active.last_mouse = { x: e.clientX, y: e.clientY };
		ModalTransform.applyFromEvent(e);
	},

	_onPointerDown(e) {
		if (!ModalTransform.active) return;
		if (e.button !== 0 && e.button !== 2) return;
		e.preventDefault();
		e.stopPropagation();
		e.stopImmediatePropagation();
		ModalTransform._swallowTrailingClick();
		if (e.button === 0) {
			ModalTransform.confirm();
		} else if (e.button === 2) {
			ModalTransform.cancel();
			preventContextMenu();
		}
	},

	_onContextMenu(e) {
		if (!ModalTransform.active) return;
		e.preventDefault();
		e.stopPropagation();
	},

	_onKeyDown(e) {
		let state = ModalTransform.active;
		if (!state) return;

		let key = e.key.toLowerCase();
		if (key === 'escape') {
			e.preventDefault();
			e.stopPropagation();
			ModalTransform.cancel();
			return;
		}
		if (key === 'enter' || key === ' ') {
			e.preventDefault();
			e.stopPropagation();
			ModalTransform.confirm();
			return;
		}
		if (key === 'x' || key === 'y' || key === 'z') {
			e.preventDefault();
			e.stopPropagation();
			state.trackball = false;
			let next_lock;
			if (e.shiftKey && state.mode !== 'rotate') {
				next_lock = ['x', 'y', 'z'].filter(a => a !== key).join('');
			} else {
				next_lock = key;
			}
			state.axis_lock = state.axis_lock === next_lock ? null : next_lock;
			ModalTransform.updateGuideLines();
			ModalTransform.applyFromEvent({
				clientX: state.last_mouse.x,
				clientY: state.last_mouse.y,
				shiftKey: e.shiftKey,
				ctrlKey: e.ctrlKey,
				metaKey: e.metaKey,
			});
			return;
		}
		if (!e.ctrlKey && !e.metaKey && !e.altKey && (key === 'g' || key === 'r' || key === 's')) {
			e.preventDefault();
			e.stopPropagation();
			let next_mode = key === 'g' ? 'grab' : (key === 'r' ? 'rotate' : 'scale');
			if (next_mode === 'rotate' && state.mode === 'rotate') {
				state.trackball = !state.trackball;
				state.axis_lock = null;
				state.start_mouse = { x: state.last_mouse.x, y: state.last_mouse.y };
				state.last_angle = Math.atan2(state.last_mouse.y - state.pivot_screen.y, state.last_mouse.x - state.pivot_screen.x);
				state.accumulated_angle = 0;
				ModalTransform.clearGuideLines();
				ModalTransform.applyFromEvent({
					clientX: state.last_mouse.x,
					clientY: state.last_mouse.y,
					shiftKey: e.shiftKey,
					ctrlKey: e.ctrlKey,
					metaKey: e.metaKey,
				});
			} else if (next_mode !== state.mode) {
				ModalTransform.start(next_mode);
			}
			return;
		}
	},
};

BARS.defineActions(function() {
	new Action('modal_grab', {
		name: 'Grab (Modal)',
		icon: 'open_with',
		category: 'transform',
		condition: { modes: ['edit', 'animate', 'pose'] },
		keybind: new Keybind({ key: 'g' }),
		click() {
			ModalTransform.start('grab');
		},
	});
	new Action('modal_rotate', {
		name: 'Rotate (Modal)',
		icon: 'sync',
		category: 'transform',
		condition: { modes: ['edit', 'animate', 'pose'] },
		keybind: new Keybind({ key: 'r' }),
		click() {
			ModalTransform.start('rotate');
		},
	});
	new Action('modal_scale', {
		name: 'Scale (Modal)',
		icon: 'aspect_ratio',
		category: 'transform',
		condition: { modes: ['edit', 'animate', 'pose'] },
		keybind: new Keybind({ key: 's' }),
		click() {
			ModalTransform.start('scale');
		},
	});
});

Object.assign(window, { ModalTransform });
