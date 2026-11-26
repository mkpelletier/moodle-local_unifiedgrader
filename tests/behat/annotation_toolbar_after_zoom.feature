@local @local_unifiedgrader @local_unifiedgrader_critical @javascript
Feature: Annotation tools stay responsive after a PDF zoom
  In order to keep marking after I zoom the PDF preview
  As a teacher with annotation rights
  I need the toolbar to keep dispatching tool changes to the active page's annotation layer

  Background:
    Given the following "courses" exist:
      | fullname        | shortname     | category |
      | Annotation Test | annot_test    | 0        |
    And the following "users" exist:
      | username | firstname | lastname | email                 |
      | teacher1 | Tess      | Acher    | teacher1@example.com  |
      | student1 | Stu       | Dent     | student1@example.com  |
    And the following "course enrolments" exist:
      | user     | course     | role           |
      | teacher1 | annot_test | editingteacher |
      | student1 | annot_test | student        |
    And the following "activities" exist:
      | activity | name            | intro    | course     | idnumber | submissiondrafts |
      | assign   | Annotation PDF  | Try me   | annot_test | annot1   | 0                |
    And the following config values are set as admin:
      | enable_assign | 1 | local_unifiedgrader |

  # This scenario is the regression marker for the v2.5.1 -> v2.5.2 sequence:
  # zoom destroys all page slots, the toolbar's _layer reference was cleared
  # for safety, and the next tool click silently no-op'd because the
  # re-link branch only ran on first render.
  #
  # The strip it drives is the unified marks strip (seg_comments); the old
  # Fabric toolbar (data-tool="pen" and friends) is withheld from the page,
  # so its buttons exist only inside a hidden container. The strip's pen and
  # select/move tools dispatch to the PDF's annotation layer, and
  # data-current-tool is stamped by AnnotationLayer only when the layer
  # actually accepts the tool, which is distinct from the strip button's
  # .active class, which moves regardless. The strip shows once the PDF has
  # loaded, so the scenario waits for that before the first click.
  Scenario: Tool clicks still dispatch after the teacher zooms in
    Given I have submitted a PDF as "student1" to "Annotation PDF"
    And I log in as "teacher1"
    And I am on the Unified Grader for activity "Annotation PDF"
    And the marking panel has loaded
    And I wait until ".local-unifiedgrader-segtools:not(.d-none) [data-segtool=\"pen\"]" "css_element" exists
    When I click on "[data-segtool=\"pen\"]" "css_element"
    Then the active annotation layer should report tool "pen"
    When I click on "[data-action=\"zoom-in\"]" "css_element"
    And I wait "1" seconds
    And I click on "[data-segtool=\"annotmove\"]" "css_element"
    Then the active annotation layer should report tool "select"
    # Back to the pen after the zoom: the same propagation path, and the one
    # that a stale layer reference would silently drop.
    When I click on "[data-segtool=\"pen\"]" "css_element"
    Then the active annotation layer should report tool "pen"
