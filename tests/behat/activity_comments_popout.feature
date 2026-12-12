@local @local_unifiedgrader @javascript
Feature: The submission comments popout on an activity page stays inside the window
  In order to read and write comments to my teacher
  As a student
  I need the whole comments popout to be visible, whatever the width of my window

  # Issue #25: on quiz, forum and BigBlueButton pages the popout was anchored to
  # the right edge of the chat icon and grew leftwards. With the icon anywhere
  # but the far right of a wide page, its left side ran off the window and the
  # comments were cut off.

  Background:
    Given the following "courses" exist:
      | fullname    | shortname | category |
      | Test Course | TC101     | 0        |
    And the following "users" exist:
      | username | firstname | lastname | email                |
      | student1 | Stu       | Dent     | student1@example.com |
    And the following "course enrolments" exist:
      | user     | course | role    |
      | student1 | TC101  | student |
    And the following config values are set as admin:
      | enable_quiz                | 1 | local_unifiedgrader |
      | enable_submission_comments | 1 | local_unifiedgrader |
    And the following "activities" exist:
      | activity | name           | course | idnumber | timeopen      | timeclose         | completion |
      | quiz     | Dated quiz     | TC101  | q1       | ##yesterday## | ##tomorrow noon## | 0          |
      | quiz     | Undated quiz   | TC101  | q2       | 0             | 0                 | 1          |

  # With dates, the chat icon joins the dates row at its far right. Without
  # them it goes into the activity information region, which can leave it near
  # the left edge of the page: the case that cut the popout off. In Boost Union
  # the dates are wider, and the row once pushed the icon off the window.
  Scenario Outline: A student opens the comments on <quiz> at <size> in Boost
    Given the following config values are set as admin:
      | theme | boost |
    And I change window size to "<size>"
    And I log in as "student1"
    And I am on the "<quiz>" "quiz activity" page
    When I open the submission comments on the activity page
    Then the submission comments popout should fit inside the window

    Examples:
      | quiz         | size     |
      | Dated quiz   | mobile   |
      | Dated quiz   | 1024x768 |
      | Dated quiz   | large    |
      | Undated quiz | mobile   |
      | Undated quiz | 1024x768 |
      | Undated quiz | large    |

  # Skipped where Boost Union is not installed, as on the CI runners.
  @theme_boost_union
  Scenario Outline: A student opens the comments on <quiz> at <size> in Boost Union
    Given the "theme_boost_union" plugin is installed
    And the following config values are set as admin:
      | theme | boost_union |
    And I change window size to "<size>"
    And I log in as "student1"
    And I am on the "<quiz>" "quiz activity" page
    When I open the submission comments on the activity page
    Then the submission comments popout should fit inside the window

    Examples:
      | quiz         | size     |
      | Dated quiz   | mobile   |
      | Dated quiz   | 1024x768 |
      | Undated quiz | mobile   |
      | Undated quiz | 1024x768 |
